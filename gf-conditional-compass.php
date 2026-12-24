<?php

/**
 * Plugin Name: Gravity Forms Conditional Compass
 * Plugin URI: https://github.com/guilamu/gf-conditional-compass
 * Description: Display field IDs and conditional logic dependencies in the Gravity Forms editor with live updates and clickable badges
 * Version: 1.4.0
 * Author: Guilamu
 * Author URI: https://github.com/guilamu
 * Text Domain: gf-conditional-compass
 * Domain Path: /languages
 * Update URI: https://github.com/guilamu/gf-conditional-compass/
 * Requires at least: 5.8
 * Requires PHP: 7.4
 * License: AGPL-3.0-or-later
 */

// Exit if accessed directly
if (! defined('ABSPATH')) {
	exit;
}

// Define plugin constants
define('GFFIELDIDCOND_VERSION', '1.4.0');
define('GFFIELDIDCOND_PLUGIN_DIR', plugin_dir_path(__FILE__));
define('GFFIELDIDCOND_PLUGIN_URL', plugin_dir_url(__FILE__));

// Include the GitHub auto-updater
require_once GFFIELDIDCOND_PLUGIN_DIR . 'includes/class-github-updater.php';

/**
 * Register with Guilamu Bug Reporter
 */
add_action('plugins_loaded', function () {
	if (class_exists('Guilamu_Bug_Reporter')) {
		Guilamu_Bug_Reporter::register(array(
			'slug'        => 'gf-conditional-compass',
			'name'        => 'Gravity Forms Conditional Compass',
			'version'     => GFFIELDIDCOND_VERSION,
			'github_repo' => 'guilamu/gf-conditional-compass',
		));
	}
}, 20);

/**
 * Add plugin row meta links.
 *
 * @param array  $links Plugin meta links.
 * @param string $file  Plugin file path.
 * @return array Modified links.
 */
function gfcc_plugin_row_meta($links, $file)
{
	if (plugin_basename(__FILE__) !== $file) {
		return $links;
	}

	$links[] = sprintf(
		'<a href="%s" class="thickbox open-plugin-details-modal" aria-label="%s" data-title="%s">%s</a>',
		esc_url(self_admin_url(
			'plugin-install.php?tab=plugin-information&plugin=gf-conditional-compass&TB_iframe=true&width=772&height=926'
		)),
		esc_attr__('More information about Gravity Forms Conditional Compass', 'gf-conditional-compass'),
		esc_attr__('Gravity Forms Conditional Compass', 'gf-conditional-compass'),
		esc_html__('View details', 'gf-conditional-compass')
	);

	if (class_exists('Guilamu_Bug_Reporter')) {
		$links[] = sprintf(
			'<a href="#" class="guilamu-bug-report-btn" data-plugin-slug="gf-conditional-compass" data-plugin-name="%s">%s</a>',
			esc_attr__('Gravity Forms Conditional Compass', 'gf-conditional-compass'),
			esc_html__('🐛 Report a Bug', 'gf-conditional-compass')
		);
	} else {
		$links[] = sprintf(
			'<a href="%s" target="_blank">%s</a>',
			'https://github.com/guilamu/guilamu-bug-reporter/releases',
			esc_html__('🐛 Report a Bug (install Bug Reporter)', 'gf-conditional-compass')
		);
	}

	return $links;
}
add_filter('plugin_row_meta', 'gfcc_plugin_row_meta', 10, 2);

/**
 * Load plugin textdomain for translations
 */
function gf_field_id_cond_load_textdomain()
{
	load_plugin_textdomain(
		'gf-conditional-compass',
		false,
		dirname(plugin_basename(__FILE__)) . '/languages'
	);
}
add_action('init', 'gf_field_id_cond_load_textdomain', 1);

/**
 * Badge visibility preferences.
 *
 * @return array JS key => user meta key.
 */
function gfcc_get_preference_keys()
{
	return array(
		'hideFieldId' => 'gfcc_hide_field_id_badges',
		'hideDepends' => 'gfcc_hide_depends_deps',
		'hideUsed'    => 'gfcc_hide_used_deps',
		'hideCopy'    => 'gfcc_hide_copy_badge',
	);
}

/**
 * Get the badge visibility preferences of the current user.
 *
 * @return array JS key => bool.
 */
function gfcc_get_preferences()
{
	$user_id     = get_current_user_id();
	$preferences = array();

	foreach (gfcc_get_preference_keys() as $key => $meta_key) {
		$preferences[$key] = get_user_meta($user_id, $meta_key, true) === '1';
	}

	return $preferences;
}

/**
 * Data shared by every script that saves a badge visibility preference.
 *
 * @return array
 */
function gfcc_get_preferences_config()
{
	return array(
		'ajaxUrl'    => admin_url('admin-ajax.php', 'relative'),
		'nonce'      => wp_create_nonce('gfcc_save_editor_setting'),
		'values'     => gfcc_get_preferences(),
		'metaKeys'   => gfcc_get_preference_keys(),
		'saveFailed' => __('This preference could not be saved. Please reload the page and try again.', 'gf-conditional-compass'),
	);
}

/**
 * Translated labels of the conditional logic operators, keyed by the operator Gravity Forms stores.
 *
 * @return array
 */
function gfcc_get_operator_labels()
{
	return array(
		'is'           => __('is', 'gf-conditional-compass'),
		'isnot'        => __('is not', 'gf-conditional-compass'),
		'>'            => __('is greater than', 'gf-conditional-compass'),
		'<'            => __('is less than', 'gf-conditional-compass'),
		'>='           => __('is greater than or equal to', 'gf-conditional-compass'),
		'<='           => __('is less than or equal to', 'gf-conditional-compass'),
		'contains'     => __('contains', 'gf-conditional-compass'),
		'starts_with'  => __('starts with', 'gf-conditional-compass'),
		'ends_with'    => __('ends with', 'gf-conditional-compass'),
		'greater_than' => __('is greater than', 'gf-conditional-compass'),
		'less_than'    => __('is less than', 'gf-conditional-compass'),
		'is_in'        => __('is in', 'gf-conditional-compass'),
		'is_not_in'    => __('is not in', 'gf-conditional-compass'),
	);
}

/**
 * Labels of the special rule sources added by GP Conditional Logic Dates.
 *
 * @return array
 */
function gfcc_get_special_field_labels()
{
	return array(
		'_gpcld_current_time' => __('Current Time', 'gf-conditional-compass'),
		'_gpcld_current_date' => __('Current Date', 'gf-conditional-compass'),
		'_gpcld_yesterday'    => __('Yesterday', 'gf-conditional-compass'),
		'_gpcld_tomorrow'     => __('Tomorrow', 'gf-conditional-compass'),
		'_gpcld_last_week'    => __('Last Week', 'gf-conditional-compass'),
		'_gpcld_next_week'    => __('Next Week', 'gf-conditional-compass'),
		'_gpcld_last_month'   => __('Last Month', 'gf-conditional-compass'),
		'_gpcld_next_month'   => __('Next Month', 'gf-conditional-compass'),
		'_gpcld_last_year'    => __('Last Year', 'gf-conditional-compass'),
		'_gpcld_next_year'    => __('Next Year', 'gf-conditional-compass'),
	);
}

/**
 * Enqueue the form editor styles and scripts.
 *
 * Only loads on the Gravity Forms editor page.
 *
 * @return void
 */
function gf_field_id_cond_enqueue_scripts()
{
	if (! class_exists('GFCommon') || ! GFCommon::is_form_editor()) {
		return;
	}

	wp_enqueue_style('gfcc-driver', GFFIELDIDCOND_PLUGIN_URL . 'assets/css/driver.css', array(), GFFIELDIDCOND_VERSION);
	wp_enqueue_style('gf-conditional-compass', GFFIELDIDCOND_PLUGIN_URL . 'assets/css/gf-conditional-compass.css', array('gfcc-driver'), GFFIELDIDCOND_VERSION);

	// Driver.js publishes itself as window.driver. Keep our copy private, and hand the global back
	// untouched, so that another plugin's Driver.js can neither break ours nor be broken by it.
	wp_enqueue_script('gfcc-driver', GFFIELDIDCOND_PLUGIN_URL . 'assets/js/driver.js', array(), GFFIELDIDCOND_VERSION, true);
	wp_add_inline_script('gfcc-driver', 'window.gfccPreviousDriver = window.driver; window.driver = undefined;', 'before');
	wp_add_inline_script('gfcc-driver', 'window.gfccDriver = window.driver && window.driver.js; window.driver = window.gfccPreviousDriver; delete window.gfccPreviousDriver;', 'after');

	wp_enqueue_script('gf-conditional-compass', GFFIELDIDCOND_PLUGIN_URL . 'assets/js/gf-conditional-compass.js', array('jquery', 'gfcc-driver'), GFFIELDIDCOND_VERSION, true);

	$data = array(
		'iconUrl'       => GFFIELDIDCOND_PLUGIN_URL . 'randomize.png',
		'preferences'   => gfcc_get_preferences_config(),
		'operators'     => gfcc_get_operator_labels(),
		'specialFields' => gfcc_get_special_field_labels(),
		'i18n'          => array(
			'field'                  => __('field', 'gf-conditional-compass'),
			'pageBreak'              => __('Page break', 'gf-conditional-compass'),
			'submitButton'           => __('Submit button', 'gf-conditional-compass'),
			/* translators: %s: name of a Page field */
			'nextButtonOf'           => __('Next button of %s', 'gf-conditional-compass'),
			'willBeDisplayedIf'      => __('will be displayed if', 'gf-conditional-compass'),
			'willBeHiddenIf'         => __('will be hidden if', 'gf-conditional-compass'),
			'isEmpty'                => __('is empty', 'gf-conditional-compass'),
			'isNotEmpty'             => __('is not empty', 'gf-conditional-compass'),
			'hasConditionalLogic'    => __('Has conditional logic', 'gf-conditional-compass'),
			'usedInConditionalLogic' => __('Used in conditional logic', 'gf-conditional-compass'),
			'usedAsConditionIn'      => __('Used as condition in', 'gf-conditional-compass'),
			'allConditionsMustBeMet' => __('All conditions must be met', 'gf-conditional-compass'),
			'anyConditionCanBeMet'   => __('Any condition can be met', 'gf-conditional-compass'),
			'andConnector'           => __(' AND ', 'gf-conditional-compass'),
			'orConnector'            => __(' OR ', 'gf-conditional-compass'),
			'isUsedByField'          => __('Is used by field ', 'gf-conditional-compass'),
			'notInAnyCondition'      => __('This field is not part of any conditional logic.', 'gf-conditional-compass'),
			'traceField'             => __('Trace the conditional logic of this field', 'gf-conditional-compass'),
			'previous'               => __('Previous', 'gf-conditional-compass'),
			'next'                   => __('Next', 'gf-conditional-compass'),
			'done'                   => __('Done', 'gf-conditional-compass'),
			'close'                  => __('Close', 'gf-conditional-compass'),
			/* translators: 1: current step, 2: number of steps */
			'progress'               => sprintf(__('%1$s of %2$s', 'gf-conditional-compass'), '{{current}}', '{{total}}'),
			/* translators: %d: field ID */
			'badgeId'                => __('ID: %d', 'gf-conditional-compass'),
			/* translators: %s: field ID used in a condition. Keep it very short. */
			'badgeCond'              => __('COND: %s', 'gf-conditional-compass'),
			'badgeSubmit'            => __('SUBMIT', 'gf-conditional-compass'),
			'badgeNext'              => __('NEXT', 'gf-conditional-compass'),
			'badgeAll'               => __('ALL', 'gf-conditional-compass'),
			'badgeAny'               => __('ANY', 'gf-conditional-compass'),
			'badgeCopy'              => __('COPY', 'gf-conditional-compass'),
			'copyConditions'         => __('Copy Conditions', 'gf-conditional-compass'),
			/* translators: %d: number of fields */
			'pasteConditionsTo'      => __('Paste Conditions to %d field(s)', 'gf-conditional-compass'),
			/* translators: %s: field ID */
			'selectFieldsToPaste'    => __('Paste conditions from field %s to', 'gf-conditional-compass'),
			'cancel'                 => __('Cancel', 'gf-conditional-compass'),
			'searchFields'           => __('Search fields...', 'gf-conditional-compass'),
			'noConditionsToCopy'     => __('No conditions to copy on this field.', 'gf-conditional-compass'),
			/* translators: %d: number of fields */
			'conditionsPasted'       => __('Conditions pasted to %d field(s)!', 'gf-conditional-compass'),
			'hideConditionSummaries' => __('Hide condition summaries', 'gf-conditional-compass'),
			'noLogicOnThisField'     => __('Gravity Forms has no conditional logic for this type of field.', 'gf-conditional-compass'),
			'cannotDependOnItself'   => __('These conditions depend on this field.', 'gf-conditional-compass'),
			'hideFieldId'            => __('Hide Field ID badges', 'gf-conditional-compass'),
			'hideDepends'            => __('Hide "Depends on" badges', 'gf-conditional-compass'),
			'hideUsed'               => __('Hide "Used by" badges', 'gf-conditional-compass'),
			'hideCopy'               => __('Hide "Copy" badges', 'gf-conditional-compass'),
		),
	);

	wp_add_inline_script('gf-conditional-compass', 'window.gfccEditor = ' . wp_json_encode($data) . ';', 'before');
}
add_action('admin_enqueue_scripts', 'gf_field_id_cond_enqueue_scripts', 100);

/**
 * Keep our assets when Gravity Forms runs in No-Conflict Mode.
 *
 * In that mode Gravity Forms dequeues every script and style that is not on its list, which left
 * only the plain ID badges in the editor.
 *
 * @param array $handles Allowed handles.
 * @return array
 */
function gfcc_register_noconflict_handles($handles)
{
	return array_merge((array) $handles, array('gfcc-driver', 'gf-conditional-compass', 'gf-conditional-compass-map'));
}
add_filter('gform_noconflict_scripts', 'gfcc_register_noconflict_handles');
add_filter('gform_noconflict_styles', 'gfcc_register_noconflict_handles');

/**
 * Add the badge container after the field label in the form editor.
 *
 * JavaScript then fills the container with the conditional logic badges, and creates it for the
 * fields that have no label, legend or section title.
 *
 * @param string $content The field HTML content.
 * @param object $field   The Gravity Forms field object.
 * @return string
 */
function gfcc_add_badge_container($content, $field)
{
	if (! is_string($content) || ! is_object($field) || empty($field->id) || ! GFCommon::is_form_editor()) {
		return $content;
	}

	// Section fields render their title as an h2/h3.gsection_title instead of a label/legend.
	$pattern = $field->type === 'section'
		? '/<h[1-6]\b[^>]*\bgsection_title\b[^>]*>.*?<\/h[1-6]>/is'
		: '/<\/(?:label|legend)>/i';

	if (! preg_match($pattern, $content, $match, PREG_OFFSET_CAPTURE)) {
		return $content;
	}

	$field_id = absint($field->id);

	// gform-theme__disable keeps the reset stylesheet of the Gravity Forms themes away from the badges.
	$badges = sprintf(
		' <div class="gfcc-field-badges gfcc-field-badges-row gform-theme__disable" data-field-id="%d"><span class="gfcc-inline-field-id not-traceable">%s</span></div>',
		$field_id,
		/* translators: %d: field ID */
		esc_html(sprintf(__('ID: %d', 'gf-conditional-compass'), $field_id))
	);

	return substr_replace($content, $badges, $match[0][1] + strlen($match[0][0]), 0);
}
add_filter('gform_field_content', 'gfcc_add_badge_container', 10, 2);

/**
 * Load the Conditional Logic Map settings page once Gravity Forms is loaded.
 *
 * @return void
 */
function gf_field_id_cond_load_conditional_map()
{
	require_once GFFIELDIDCOND_PLUGIN_DIR . 'includes/class-gf-conditional-compass-map.php';

	GF_Conditional_Logic_Map::get_instance();
}
add_action('gform_loaded', 'gf_field_id_cond_load_conditional_map');

/**
 * AJAX handler for saving a badge visibility preference.
 *
 * @return void
 */
function gfcc_ajax_save_editor_setting()
{
	check_ajax_referer('gfcc_save_editor_setting', 'nonce');

	// Administrators usually hold gform_full_access rather than the individual capabilities, so
	// current_user_can() alone would turn them away.
	if (! class_exists('GFCommon') || ! GFCommon::current_user_can_any('gravityforms_edit_forms')) {
		wp_send_json_error('Unauthorized', 403);
	}

	$setting = isset($_POST['setting']) ? sanitize_key(wp_unslash($_POST['setting'])) : '';

	if (! in_array($setting, gfcc_get_preference_keys(), true)) {
		wp_send_json_error('Invalid setting', 400);
	}

	update_user_meta(get_current_user_id(), $setting, empty($_POST['value']) ? '0' : '1');
	wp_send_json_success();
}
add_action('wp_ajax_gfcc_save_editor_setting', 'gfcc_ajax_save_editor_setting');
