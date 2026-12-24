<?php

/**
 * Conditional Logic Map Class
 *
 * Handles the form settings page for displaying conditional logic relationships
 *
 * @package Gravity_Conditional_Compass
 * @since 0.9.4
 */

// Exit if accessed directly
if (! defined('ABSPATH')) {
	exit;
}

/**
 * Class GF_Conditional_Logic_Map
 *
 * Singleton class for managing the Conditional Logic Map settings page.
 */
class GF_Conditional_Logic_Map
{

	/**
	 * Instance of this class
	 *
	 * @var GF_Conditional_Logic_Map|null
	 */
	private static $instance = null;

	/**
	 * Get instance of this class
	 *
	 * @return GF_Conditional_Logic_Map
	 */
	public static function get_instance()
	{
		if (null === self::$instance) {
			self::$instance = new self();
		}
		return self::$instance;
	}

	/**
	 * Constructor
	 */
	private function __construct()
	{
		add_filter('gform_form_settings_menu', array($this, 'add_settings_menu'), 10, 2);
		add_action('gform_form_settings_page_gf_conditional_logic_map', array($this, 'settings_page'));
		add_action('admin_enqueue_scripts', array($this, 'enqueue_assets'));
	}

	/**
	 * Get the compass icon SVG markup
	 *
	 * @return string SVG icon markup
	 */
	private function get_compass_icon()
	{
		return '<svg width="20" height="20" viewBox="0 0 570 570" xmlns="http://www.w3.org/2000/svg" fill="currentColor">
			<g transform="translate(0,570) scale(0.1,-0.1)">
				<path d="M2595 5689 c-241 -23 -506 -83 -730 -165 -263 -97 -583 -278 -800 -454 -44 -35 -136 -118 -204 -184 -890 -870 -1114 -2197 -558 -3309 367 -736 1048 -1285 1842 -1487 670 -171 1359 -97 1975 211 287 144 505 302 741 538 236 236 394 454 538 741 401 803 401 1737 0 2540 -174 347 -425 665 -724 917 -227 191 -559 384 -840 487 -386 142 -838 202 -1240 165z m513 -399 c196 -21 418 -73 592 -137 807 -301 1399 -1001 1559 -1843 56 -292 56 -628 0 -920 -131 -690 -555 -1292 -1161 -1651 -301 -179 -641 -292 -990 -329 -125 -13 -391 -13 -516 0 -926 99 -1718 715 -2045 1590 -149 401 -188 873 -106 1311 179 966 960 1757 1923 1945 214 41 533 56 744 34z"/>
				<path d="M3910 4449 c-30 -4 -73 -14 -95 -22 -89 -33 -1544 -671 -1595 -700 -71 -41 -197 -161 -237 -229 -32 -52 -679 -1526 -713 -1624 -60 -170 -13 -361 119 -487 118 -113 287 -162 437 -127 63 14 1615 694 1681 736 88 56 183 160 230 251 23 43 189 420 371 838 349 801 361 835 347 944 -21 151 -91 266 -210 343 -97 63 -226 93 -335 77z m125 -414 c16 -15 25 -36 25 -54 0 -35 -647 -1527 -688 -1586 -15 -22 -45 -52 -67 -67 -55 -38 -1553 -690 -1588 -691 -39 -1 -77 38 -77 79 0 22 115 297 324 776 178 409 333 762 344 784 33 65 87 105 227 167 740 327 1415 616 1443 616 22 1 41 -7 57 -24z"/>
				<path d="M2757 3230 c-111 -28 -209 -110 -260 -218 -29 -61 -32 -76 -32 -162 0 -86 3 -101 32 -162 40 -84 107 -151 193 -192 58 -28 75 -31 160 -31 85 0 102 3 160 31 83 39 155 111 194 194 28 58 31 75 31 160 0 85 -3 102 -31 160 -64 136 -186 219 -332 226 -42 2 -94 -1 -115 -6z"/>
			</g>
		</svg>';
	}

	/**
	 * Add settings menu item
	 *
	 * @param array $menu_items Menu items
	 * @param int   $form_id    Form ID
	 * @return array Modified menu items
	 */
	public function add_settings_menu($menu_items, $form_id)
	{
		$menu_items[] = array(
			'name'         => 'gf_conditional_logic_map',
			'label'        => 'Conditional Compass',
			'icon'         => $this->get_compass_icon(),
			'capabilities' => array('gravityforms_edit_forms'),
		);

		return $menu_items;
	}

	/**
	 * Enqueue CSS and JS assets
	 *
	 * Only loads assets on the Conditional Logic Map settings page.
	 *
	 * @param string $hook Current admin page hook
	 * @return void
	 */
	public function enqueue_assets($hook)
	{
		// Early return if not on Gravity Forms settings pages
		if (strpos($hook, 'gf_edit_forms') === false) {
			return;
		}

		// Early return if not on the conditional logic map page
		$subview = sanitize_text_field(rgget('subview'));
		if ($subview !== 'gf_conditional_logic_map' || ! GFCommon::current_user_can_any('gravityforms_edit_forms')) {
			return;
		}

		// Enqueue styles
		wp_enqueue_style(
			'gf-conditional-compass-map',
			GFFIELDIDCOND_PLUGIN_URL . 'assets/css/gf-conditional-compass-map.css',
			array(),
			GFFIELDIDCOND_VERSION
		);

		wp_enqueue_script(
			'gf-conditional-compass-map',
			GFFIELDIDCOND_PLUGIN_URL . 'assets/js/gf-conditional-compass-map.js',
			array('jquery'),
			GFFIELDIDCOND_VERSION,
			true
		);

		$form = GFAPI::get_form(absint(rgget('id')));

		$data = array(
			'map'         => is_array($form) ? $this->get_map_data($form) : null,
			'preferences' => gfcc_get_preferences_config(),
			'i18n'        => array(
				'copiedToClipboard' => __('Copied to clipboard!', 'gf-conditional-compass'),
				'copyFailed'        => __('Failed to copy. Please select and copy manually.', 'gf-conditional-compass'),
				'noFields'          => __('No fields found.', 'gf-conditional-compass'),
				/* translators: %s: field ID */
				'fieldNumber'       => __('Field %s', 'gf-conditional-compass'),
				'nextButton'        => __('Next button', 'gf-conditional-compass'),
				'showIf'            => __('SHOW IF', 'gf-conditional-compass'),
				'hideIf'            => __('HIDE IF', 'gf-conditional-compass'),
				'all'               => __('ALL', 'gf-conditional-compass'),
				'any'               => __('ANY', 'gf-conditional-compass'),
				'isUsedBy'          => __('IS USED BY', 'gf-conditional-compass'),
				/* translators: %s: condition, such as "is greater than 3" */
				'condition'         => __('(condition: %s)', 'gf-conditional-compass'),
				'sentenceStart'     => __('The %1$s field (%2$s),', 'gf-conditional-compass'),
				/* translators: 1: name of the Page field, 2: field ID */
				'sentenceStartNext' => __('The Next button of the %1$s field (%2$s),', 'gf-conditional-compass'),
				/* translators: %1$s: text of the submit button */
				'sentenceStartSubmit' => __('The submit button (%1$s),', 'gf-conditional-compass'),
				'unnamed'           => __('unnamed', 'gf-conditional-compass'),
				'willBeShown'       => __('will be shown if', 'gf-conditional-compass'),
				'willBeHidden'      => __('will be hidden if', 'gf-conditional-compass'),
				'connectorAnd'      => __(' AND ', 'gf-conditional-compass'),
				'connectorOr'       => __(' OR ', 'gf-conditional-compass'),
				'conditionPart'     => __('the %1$s field (%2$s) %3$s', 'gf-conditional-compass'),
			),
		);

		wp_add_inline_script(
			'gf-conditional-compass-map',
			'window.gfccMap = ' . wp_json_encode($data, JSON_HEX_TAG | JSON_HEX_AMP) . ';',
			'before'
		);
	}

	/**
	 * Render the settings page
	 *
	 * @return void
	 */
	public function settings_page()
	{
		$form_id = absint(rgget('id'));

		if (! $form_id) {
			$this->render_error_message(__('Invalid form ID.', 'gf-conditional-compass'));
			return;
		}

		$form = GFAPI::get_form($form_id);

		if (is_wp_error($form) || ! $form) {
			$this->render_error_message(__('Form not found.', 'gf-conditional-compass'));
			return;
		}

		// Validate form structure
		if (! is_array($form) || ! isset($form['fields'])) {
			$this->render_error_message(__('Invalid form structure.', 'gf-conditional-compass'));
			return;
		}

		GFFormSettings::page_header();
		$this->render_map_ui($form);
		GFFormSettings::page_footer();
	}

	/**
	 * Render error message
	 *
	 * @param string $message Error message to display
	 * @return void
	 */
	private function render_error_message($message)
	{
		echo '<div class="notice notice-error"><p>' . esc_html($message) . '</p></div>';
	}

	/**
	 * Get form title and description for display
	 *
	 * @param array $form Form object
	 * @return array Array with 'name' and 'description' keys
	 */
	private function get_form_info($form)
	{
		return array(
			'name'        => ! empty($form['title']) ? $form['title'] : __('Untitled Form', 'gf-conditional-compass'),
			'description' => ! empty($form['description']) ? $form['description'] : '',
		);
	}

	/**
	 * Get formatted map title
	 *
	 * @param array $form Form object
	 * @return string Formatted title
	 */
	private function get_map_title($form)
	{
		$form_info = $this->get_form_info($form);

		if (! empty($form_info['description'])) {
			return sprintf(
				/* translators: 1: form title, 2: form description */
				__('Conditional Logic Map for form %1$s (%2$s)', 'gf-conditional-compass'),
				$form_info['name'],
				$form_info['description']
			);
		}

		return sprintf(
			/* translators: %s: form title */
			__('Conditional Logic Map for form %s', 'gf-conditional-compass'),
			$form_info['name']
		);
	}

	/**
	 * Get the fields, their conditions and their usages, ready to be laid out by the map script.
	 *
	 * @param array $form Form object
	 * @return array
	 */
	private function get_map_data($form)
	{
		$items = array();

		foreach ($this->flatten_fields(rgar($form, 'fields')) as $field) {
			$groups = array($this->get_logic_group($field->conditionalLogic, false));

			if ($field->type === 'page' && is_array($field->nextButton)) {
				$groups[] = $this->get_logic_group(rgar($field->nextButton, 'conditionalLogic'), true);
			}

			$items[(string) $field->id] = array(
				'id'     => (string) $field->id,
				'type'   => ucfirst((string) $field->type),
				'label'  => $this->get_field_label($field),
				'inputs' => $this->get_input_labels($field),
				'groups' => array_values(array_filter($groups)),
				'usedBy' => array(),
			);
		}

		$button = $this->get_logic_group(rgars($form, 'button/conditionalLogic'), false);

		if ($button) {
			$items['submit'] = array(
				'id'     => 'submit',
				'type'   => __('Submit button', 'gf-conditional-compass'),
				'label'  => $this->clean_label(rgars($form, 'button/text')),
				'inputs' => array(),
				'groups' => array($button),
				'usedBy' => array(),
			);
		}

		foreach ($items as $id => $item) {
			foreach ($item['groups'] as $group_index => $group) {
				foreach ($group['rules'] as $rule_index => $rule) {
					$source = $rule['source'];
					$used   = preg_match('/^(\d+)(?:\.\d+)?$/', $source, $match) && isset($items[$match[1]]) ? $match[1] : null;

					$items[$id]['groups'][$group_index]['rules'][$rule_index]['label'] = $this->get_source_label($source, $used === null ? null : $items[$used]);
					$items[$id]['groups'][$group_index]['rules'][$rule_index]['isField'] = $used !== null || is_numeric($source);

					if ($used !== null) {
						$items[$used]['usedBy'][] = array(
							'id'        => (string) $id,
							'isNext'    => $group['isNext'],
							'condition' => $rule['condition'],
						);
					}
				}
			}
		}

		return array(
			'title' => $this->get_map_title($form),
			'items' => array_values($items),
		);
	}

	/**
	 * List every field, including those nested in a Repeater.
	 *
	 * @param array|null $fields Array of field objects
	 * @return array
	 */
	private function flatten_fields($fields)
	{
		$list = array();

		foreach (is_array($fields) ? $fields : array() as $field) {
			if (! is_object($field) || empty($field->id)) {
				continue;
			}

			$list[] = $field;

			if (is_array($field->fields)) {
				$list = array_merge($list, $this->flatten_fields($field->fields));
			}
		}

		return $list;
	}

	/**
	 * Normalize a conditional logic object.
	 *
	 * @param mixed $logic   Conditional logic
	 * @param bool  $is_next Whether it controls the Next button of a page
	 * @return array|null Null when there is no active rule
	 */
	private function get_logic_group($logic, $is_next)
	{
		if (! is_array($logic) || empty($logic['rules']) || ! is_array($logic['rules']) || (isset($logic['enabled']) && ! $logic['enabled'])) {
			return null;
		}

		$rules = array();

		foreach ($logic['rules'] as $rule) {
			if (! is_array($rule) || empty($rule['fieldId'])) {
				continue;
			}

			$rules[] = array(
				'source'    => (string) $rule['fieldId'],
				'condition' => $this->get_condition_text($rule),
			);
		}

		if (! $rules) {
			return null;
		}

		return array(
			'isNext' => $is_next,
			'isHide' => rgar($logic, 'actionType') === 'hide',
			'isAny'  => rgar($logic, 'logicType') === 'any',
			'rules'  => $rules,
		);
	}

	/**
	 * Describe the operator and value of a rule: "is greater than 3", "is empty".
	 *
	 * @param array $rule Conditional logic rule
	 * @return string
	 */
	private function get_condition_text($rule)
	{
		$operator = rgar($rule, 'operator') ? $rule['operator'] : 'is';
		$value    = isset($rule['value']) && is_scalar($rule['value']) ? (string) $rule['value'] : '';

		// Compare with an empty string: "0" is a value like any other.
		if ($value === '' && $operator === 'is') {
			return __('is empty', 'gf-conditional-compass');
		}

		if ($value === '' && $operator === 'isnot') {
			return __('is not empty', 'gf-conditional-compass');
		}

		$labels = gfcc_get_operator_labels();

		return trim((isset($labels[$operator]) ? $labels[$operator] : $operator) . ' ' . $value);
	}

	/**
	 * Get the label of what a rule relies on: a field, one of its inputs, or a special source.
	 *
	 * @param string     $source Rule fieldId
	 * @param array|null $item   Map item of the field, if any
	 * @return string
	 */
	private function get_source_label($source, $item)
	{
		if ($item) {
			return isset($item['inputs'][$source]) ? trim($item['label'] . ' (' . $item['inputs'][$source] . ')') : $item['label'];
		}

		$special = gfcc_get_special_field_labels();

		return isset($special[$source]) ? $special[$source] : $source;
	}

	/**
	 * Get the labels of the inputs of a field, keyed by input ID.
	 *
	 * @param object $field Field object
	 * @return array
	 */
	private function get_input_labels($field)
	{
		$labels = array();

		foreach (is_array($field->inputs) ? $field->inputs : array() as $input) {
			if (isset($input['id'])) {
				$labels[(string) $input['id']] = $this->clean_label(rgar($input, 'customLabel') ? $input['customLabel'] : rgar($input, 'label'));
			}
		}

		return $labels;
	}

	/**
	 * Get the admin label of a field, or its label.
	 *
	 * @param object $field Field object
	 * @return string
	 */
	private function get_field_label($field)
	{
		return $this->clean_label($field->adminLabel ? $field->adminLabel : $field->label);
	}

	/**
	 * Turn a label that may hold markup into plain text on a single line.
	 *
	 * @param mixed $label Label
	 * @return string
	 */
	private function clean_label($label)
	{
		return html_entity_decode(wp_strip_all_tags((string) $label, true), ENT_QUOTES, 'UTF-8');
	}

	/**
	 * Render the map UI
	 *
	 * @param array $form Form object
	 * @return void
	 */
	private function render_map_ui($form)
	{
		$preferences = gfcc_get_preferences();
?>
		<!-- Form Builder Section -->
		<div class="gform-settings-panel">
			<header class="gform-settings-panel__header">
				<h4 class="gform-settings-panel__title"><?php esc_html_e('Form builder settings', 'gf-conditional-compass'); ?></h4>
			</header>

			<div class="gform-settings-panel__content">
				<div class="gfcl-filters">
					<label class="gfcl-toggle">
						<input type="checkbox" id="gfcc-hide-field-id-badges-toggle" class="gfcl-toggle-input" data-gfcc-preference="hideFieldId" <?php checked($preferences['hideFieldId']); ?>>
						<span class="gfcl-toggle-slider"></span>
						<span class="gfcl-toggle-label"><?php esc_html_e('Hide Field ID badges', 'gf-conditional-compass'); ?></span>
					</label>

					<label class="gfcl-toggle">
						<input type="checkbox" id="gfcc-hide-depends-deps-toggle" class="gfcl-toggle-input" data-gfcc-preference="hideDepends" <?php checked($preferences['hideDepends']); ?>>
						<span class="gfcl-toggle-slider"></span>
						<span class="gfcl-toggle-label"><?php esc_html_e('Hide "Depends on" badges', 'gf-conditional-compass'); ?></span>
					</label>

					<label class="gfcl-toggle">
						<input type="checkbox" id="gfcc-hide-used-deps-toggle" class="gfcl-toggle-input" data-gfcc-preference="hideUsed" <?php checked($preferences['hideUsed']); ?>>
						<span class="gfcl-toggle-slider"></span>
						<span class="gfcl-toggle-label"><?php esc_html_e('Hide "Used by" badges', 'gf-conditional-compass'); ?></span>
					</label>

					<label class="gfcl-toggle">
						<input type="checkbox" id="gfcc-hide-copy-badge-toggle" class="gfcl-toggle-input" data-gfcc-preference="hideCopy" <?php checked($preferences['hideCopy']); ?>>
						<span class="gfcl-toggle-slider"></span>
						<span class="gfcl-toggle-label"><?php esc_html_e('Hide "Copy" badges', 'gf-conditional-compass'); ?></span>
					</label>
				</div>
			</div>
		</div>

		<!-- Conditional Logic Map Section -->
		<div class="gform-settings-panel">
			<header class="gform-settings-panel__header">
				<h4 class="gform-settings-panel__title"><?php esc_html_e('Conditional Logic Map', 'gf-conditional-compass'); ?></h4>
			</header>

			<div class="gform-settings-panel__content">
				<div class="gfcl-map-container">
					<div class="gfcl-map-header">
						<label class="gform-settings-label">
							<?php echo esc_html($this->get_map_title($form)); ?>
						</label>
						<button type="button" class="button button-secondary gfcl-copy-button" id="gfcl-copy-map">
							<span class="dashicons dashicons-clipboard"></span>
							<?php esc_html_e('Copy to Clipboard', 'gf-conditional-compass'); ?>
						</button>
					</div>

					<!-- Filter Toggles -->
					<div class="gfcl-filters">
						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-hide-field-number" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Hide field number', 'gf-conditional-compass'); ?></span>
						</label>

						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-hide-field-type" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Hide field type', 'gf-conditional-compass'); ?></span>
						</label>

						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-hide-unused" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Hide fields not in any condition', 'gf-conditional-compass'); ?></span>
						</label>

						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-hide-used-by" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Hide "is used" dependencies', 'gf-conditional-compass'); ?></span>
						</label>

						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-hide-depends-on" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Hide "depends on" dependencies', 'gf-conditional-compass'); ?></span>
						</label>

						<label class="gfcl-toggle">
							<input type="checkbox" id="gfcl-full-english-toggle" class="gfcl-toggle-input">
							<span class="gfcl-toggle-slider"></span>
							<span class="gfcl-toggle-label"><?php esc_html_e('Natural Language', 'gf-conditional-compass'); ?></span>
						</label>
					</div>

					<textarea
						id="gfcl-map-textarea"
						class="gfcl-map-textarea"
						aria-label="<?php esc_attr_e('Conditional Logic Map', 'gf-conditional-compass'); ?>"></textarea>
					<p class="gfcl-help-text">
						<?php esc_html_e('This is a text-based map showing all conditional logic relationships in your form. Use the button above to copy the entire map to your clipboard.', 'gf-conditional-compass'); ?>
					</p>
					<div id="gfcl-copy-notice" class="gfcl-copy-notice" role="status" style="display: none;">
						<span class="dashicons dashicons-yes-alt"></span>
						<span class="gfcl-copy-notice-text"></span>
					</div>
				</div>
			</div>
		</div>
<?php
	}
}
