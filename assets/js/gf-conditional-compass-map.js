/**
 * Conditional Logic Map JavaScript
 *
 * Lays out the map of the Conditional Compass form settings page from the data sent by PHP, applies
 * the display filters, copies the result, and saves the badge visibility preferences.
 *
 * @package Gravity_Conditional_Compass
 * @since 0.9.4
 */

(function ($) {
	'use strict';

	var data = window.gfccMap;

	if (!data) {
		console.warn('Gravity Forms Conditional Compass: map data not loaded');
		return;
	}

	var i18n = data.i18n;
	var noticeTimer = null;

	/**
	 * Fill in %s, %1$s, %2$s... Functions are used so that "$&" in a label stays literal.
	 */
	function format(pattern) {
		var values = Array.prototype.slice.call(arguments, 1);

		return pattern.replace(/%(?:(\d)\$)?s/g, function (match, position) {
			return values[position ? position - 1 : 0];
		});
	}

	function getFieldNumber(id) {
		return id === 'submit' ? '' : format(i18n.fieldNumber, id);
	}

	function join(parts) {
		return parts.filter(Boolean).join(' ');
	}

	/**
	 * Detailed map: every field, what it depends on and what uses it.
	 */
	function renderMap(map, filters) {
		var lines = [map.title, new Array(80).join('═'), ''];
		var byId = {};

		if (!map.items.length) {
			return lines.concat(i18n.noFields).join('\n');
		}

		map.items.forEach(function (item) {
			byId[item.id] = item;
		});

		map.items.forEach(function (item) {
			if (filters.hideUnused && !item.groups.length && !item.usedBy.length) {
				return;
			}

			lines.push(join([
				filters.hideNumber ? '' : getFieldNumber(item.id),
				filters.hideType ? '' : '[' + item.type + ']',
				'"' + item.label + '"'
			]));

			if (!filters.hideDependsOn) {
				item.groups.forEach(function (group) {
					var action = (group.isNext ? i18n.nextButton + ' - ' : '') + (group.isHide ? i18n.hideIf : i18n.showIf);

					group.rules.forEach(function (rule, position) {
						if (position > 0) {
							lines.push('      [' + (group.isAny ? i18n.any : i18n.all) + ']');
						}

						lines.push('  ╚═[' + action + ']═> ' + join([
							rule.isField && !filters.hideNumber ? getFieldNumber(rule.source) : '',
							'"' + rule.label + '"',
							rule.condition
						]));
					});
				});
			}

			if (!filters.hideUsedBy) {
				item.usedBy.forEach(function (usage) {
					var user = byId[usage.id];

					lines.push('  └─> ' + join([
						i18n.isUsedBy,
						filters.hideNumber || usage.id === 'submit' ? '"' + (user.label || user.type) + '"' : getFieldNumber(usage.id),
						usage.id === 'submit' ? '[' + user.type + ']' : '',
						usage.isNext ? '[' + i18n.nextButton + ']' : '',
						format(i18n.condition, usage.condition)
					]));
				});
			}

			lines.push('');
		});

		return lines.join('\n');
	}

	/**
	 * Natural language: one sentence per field that has conditions.
	 */
	function renderSentences(map) {
		var sentences = [];

		map.items.forEach(function (item) {
			item.groups.forEach(function (group) {
				var conditions = group.rules.map(function (rule) {
					return rule.isField
						? format(i18n.conditionPart, rule.label || i18n.unnamed, rule.source, rule.condition)
						: rule.label + ' ' + rule.condition;
				});

				var start = item.id === 'submit' ? i18n.sentenceStartSubmit : (group.isNext ? i18n.sentenceStartNext : i18n.sentenceStart);

				sentences.push(
					format(start, item.label || item.type, item.id) +
					' ' + (group.isHide ? i18n.willBeHidden : i18n.willBeShown) +
					' ' + conditions.join(group.isAny ? i18n.connectorOr : i18n.connectorAnd) + '.'
				);
			});
		});

		return [map.title].concat(sentences).join('\n\n');
	}

	function render() {
		if (!data.map) {
			return;
		}

		function isChecked(id) {
			return $('#' + id).is(':checked');
		}

		$('#gfcl-map-textarea').val(isChecked('gfcl-full-english-toggle')
			? renderSentences(data.map)
			: renderMap(data.map, {
				hideNumber: isChecked('gfcl-hide-field-number'),
				hideType: isChecked('gfcl-hide-field-type'),
				hideUnused: isChecked('gfcl-hide-unused'),
				hideUsedBy: isChecked('gfcl-hide-used-by'),
				hideDependsOn: isChecked('gfcl-hide-depends-on')
			}));
	}

	function showNotice(isSuccess, message) {
		var $notice = $('#gfcl-copy-notice');

		$notice.find('.gfcl-copy-notice-text').text(message);
		$notice.find('.dashicons').toggleClass('dashicons-yes-alt', isSuccess).toggleClass('dashicons-warning', !isSuccess);
		$notice.toggleClass('success', isSuccess).toggleClass('error', !isSuccess).stop(true, true).fadeIn(300);

		clearTimeout(noticeTimer);
		noticeTimer = setTimeout(function () {
			$notice.fadeOut(300);
		}, 3000);
	}

	function copyMap() {
		var textarea = document.getElementById('gfcl-map-textarea');

		function fallback() {
			var isCopied = false;

			textarea.focus();
			textarea.select();

			try {
				isCopied = document.execCommand('copy');
			} catch (error) {
				// Reported by the notice below.
			}

			showNotice(isCopied, isCopied ? i18n.copiedToClipboard : i18n.copyFailed);
		}

		// The Clipboard API only exists on https:// and localhost.
		if (navigator.clipboard && navigator.clipboard.writeText) {
			navigator.clipboard.writeText(textarea.value).then(function () {
				showNotice(true, i18n.copiedToClipboard);
			}, fallback);
		} else {
			fallback();
		}
	}

	function savePreference() {
		var input = this;
		var config = data.preferences;

		$.post(config.ajaxUrl, {
			action: 'gfcc_save_editor_setting',
			nonce: config.nonce,
			setting: config.metaKeys[input.getAttribute('data-gfcc-preference')],
			value: input.checked ? 1 : 0
		}).fail(function () {
			input.checked = !input.checked;
			showNotice(false, config.saveFailed);
		});
	}

	$(function () {
		render();

		$('.gfcl-map-container').on('change', '.gfcl-toggle-input', render);
		$('#gfcl-copy-map').on('click', copyMap);
		$('[data-gfcc-preference]').on('change', savePreference);
	});

})(jQuery);
