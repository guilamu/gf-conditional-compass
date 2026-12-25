/**
 * Gravity Forms Conditional Compass - Form Builder JavaScript
 *
 * Displays field IDs and conditional logic badges in the Gravity Forms editor, with a visual trace
 * and copy/paste of the rules.
 *
 * The badges are always computed from the live `form` object: it is read, never modified, except
 * when the user pastes conditions.
 *
 * @package Gravity_Conditional_Compass
 */

(function ($) {
	'use strict';

	var data = window.gfccEditor;

	if (!data) {
		console.warn('Gravity Forms Conditional Compass: editor data not loaded');
		return;
	}

	var i18n = data.i18n;
	var SUBMIT_ID = 'submit';
	var REFRESH_DELAY = 150;

	// Collapsed badge groups, by field ID. Kept here because Gravity Forms re-renders the fields.
	var collapsed = {};
	var refreshTimer = null;

	/* ---------------------------------------------------------------------
	 * Text helpers
	 * ------------------------------------------------------------------- */

	function escapeHtml(value) {
		return String(value === null || typeof value === 'undefined' ? '' : value)
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
			.replace(/'/g, '&#039;');
	}

	/**
	 * Labels may contain markup. DOMParser documents are inert: nothing in them loads or runs.
	 */
	function plainText(value) {
		var text = String(value === null || typeof value === 'undefined' ? '' : value);

		if (/[<&]/.test(text)) {
			text = new DOMParser().parseFromString(text, 'text/html').body.textContent || '';
		}

		return text.trim();
	}

	/**
	 * Replace the first placeholder. A function is used so that "$&" in a label stays literal.
	 */
	function format(pattern, value) {
		return pattern.replace(/%[sd]/, function () {
			return value;
		});
	}

	/* ---------------------------------------------------------------------
	 * Form model
	 * ------------------------------------------------------------------- */

	/**
	 * Get the usable rules of a conditional logic object. Imported forms may hold empty ones.
	 */
	function getRules(logic) {
		return (logic && Array.isArray(logic.rules) ? logic.rules : []).filter(function (rule) {
			return rule && rule.fieldId;
		});
	}

	function hasRules(logic) {
		return getRules(logic).length > 0 && !('enabled' in logic && !logic.enabled);
	}

	/**
	 * Get the ID of the field a rule relies on: "4.3" (First name) belongs to field 4. Entry meta
	 * and special sources such as _gpcld_current_time do not belong to a field.
	 *
	 * @return {string|null}
	 */
	function getRuleFieldId(rule) {
		var match = /^(\d+)(?:\.\d+)?$/.exec(String(rule.fieldId));

		return match ? match[1] : null;
	}

	/**
	 * Index the form: every field (including those nested in a Repeater), the submit button, the
	 * conditional logic each of them holds, and who uses whom.
	 *
	 * @return {{nodes: Object, order: string[]}}
	 */
	function buildIndex() {
		var index = { nodes: {}, order: [] };
		var form = window.form;

		function add(node) {
			node.usedBy = []; // IDs of the fields that rely on this one
			node.usages = []; // The same, by kind of logic: a page and its Next button are two usages
			index.nodes[node.id] = node;
			index.order.push(node.id);
		}

		function addFields(fields, isNested) {
			(fields || []).forEach(function (field) {
				if (!field || !field.id) {
					return;
				}

				var node = { id: String(field.id), object: field, isNested: isNested, groups: [] };

				if (hasRules(field.conditionalLogic)) {
					node.groups.push({ kind: field.type === 'page' ? 'page' : 'field', logic: field.conditionalLogic });
				}

				if (field.type === 'page' && field.nextButton && hasRules(field.nextButton.conditionalLogic)) {
					node.groups.push({ kind: 'next', logic: field.nextButton.conditionalLogic });
				}

				add(node);

				if (Array.isArray(field.fields)) {
					addFields(field.fields, true);
				}
			});
		}

		if (!form) {
			return index;
		}

		addFields(form.fields, false);

		if (form.button) {
			add({
				id: SUBMIT_ID,
				object: form.button,
				isNested: false,
				groups: hasRules(form.button.conditionalLogic) ? [{ kind: 'submit', logic: form.button.conditionalLogic }] : []
			});
		}

		index.order.forEach(function (id) {
			index.nodes[id].groups.forEach(function (group) {
				getRules(group.logic).forEach(function (rule) {
					var used = index.nodes[getRuleFieldId(rule)];

					if (!used) {
						return;
					}

					if (used.usedBy.indexOf(id) === -1) {
						used.usedBy.push(id);
					}

					if (!used.usages.some(function (usage) {
						return usage.id === id && usage.kind === group.kind;
					})) {
						used.usages.push({ id: id, kind: group.kind });
					}
				});
			});
		});

		return index;
	}

	function getNodeLabel(node) {
		if (node.id === SUBMIT_ID) {
			return plainText(node.object.text) || i18n.submitButton;
		}

		return plainText(node.object.adminLabel) ||
			plainText(node.object.label) ||
			(node.object.type === 'page' ? i18n.pageBreak : i18n.field) + ' ' + node.id;
	}

	/**
	 * Get the label of the field, input, entry meta or special source a rule relies on.
	 */
	function getRuleSourceLabel(index, rule) {
		var source = String(rule.fieldId);
		var node = index.nodes[getRuleFieldId(rule)];

		if (node) {
			var label = getNodeLabel(node);

			(Array.isArray(node.object.inputs) ? node.object.inputs : []).some(function (input) {
				if (input && String(input.id) === source && source !== node.id) {
					label += ' (' + (plainText(input.customLabel) || plainText(input.label)) + ')';
					return true;
				}
				return false;
			});

			return label;
		}

		if (data.specialFields[source]) {
			return data.specialFields[source];
		}

		if (window.entry_meta && window.entry_meta[source] && window.entry_meta[source].label) {
			return plainText(window.entry_meta[source].label);
		}

		return i18n.field + ' ' + source;
	}

	/**
	 * Split a rule condition into its operator and value: "is greater than" + "3", or "is empty".
	 */
	function getRuleCondition(rule) {
		var operator = rule.operator || 'is';
		var isEmpty = rule.value === '' || rule.value === null || typeof rule.value === 'undefined';

		if (isEmpty && operator === 'is') {
			return { operator: i18n.isEmpty, value: '' };
		}

		if (isEmpty && operator === 'isnot') {
			return { operator: i18n.isNotEmpty, value: '' };
		}

		return { operator: data.operators[operator] || operator, value: isEmpty ? '' : String(rule.value) };
	}

	function getRuleText(index, rule) {
		var condition = getRuleCondition(rule);

		return getRuleSourceLabel(index, rule) + ' ' + condition.operator + (condition.value === '' ? '' : ' ' + condition.value);
	}

	function getActionText(logic) {
		return logic.actionType === 'hide' ? i18n.willBeHiddenIf : i18n.willBeDisplayedIf;
	}

	function isAnyLogic(logic) {
		return String(logic.logicType).toLowerCase() === 'any';
	}

	function getConnector(logic) {
		return isAnyLogic(logic) ? i18n.orConnector : i18n.andConnector;
	}

	/**
	 * Name of what a logic shows or hides: the field itself, or the Next button of a page.
	 */
	function getTargetLabel(node, kind) {
		var label = getNodeLabel(node);

		return kind === 'next' ? format(i18n.nextButtonOf, label) : label;
	}

	/* ---------------------------------------------------------------------
	 * Badges
	 * ------------------------------------------------------------------- */

	function getFieldElement(id) {
		return document.getElementById('field_' + id);
	}

	/**
	 * Get the badge container of a field, creating it when its markup has no label to hang it on.
	 *
	 * @return {Element|null}
	 */
	function getBadgeContainer(id) {
		var fieldElement = getFieldElement(id);

		if (!fieldElement) {
			return null;
		}

		var container = fieldElement.querySelector('.gfcc-field-badges[data-field-id="' + id + '"]');
		var wrapper = fieldElement.querySelector('.gfield-admin-wrapper') || fieldElement;

		if (!container) {
			container = document.createElement('div');
			// gform-theme__disable keeps the reset stylesheet of the Gravity Forms themes away from the badges.
			container.className = 'gfcc-field-badges gfcc-field-badges-row gform-theme__disable' + (id === SUBMIT_ID ? ' gfcc-field-badges-submit' : '');
			container.setAttribute('data-field-id', id);

			var anchor = Array.prototype.filter.call(wrapper.children, function (child) {
				return !child.matches('.gfield-admin-icons, .gfield-compact-icons');
			})[0];

			wrapper.insertBefore(container, anchor || null);
		}

		wrapper.classList.add('gfcc-has-badge-row');

		return container;
	}

	/**
	 * Build the markup of one badge.
	 *
	 * @param {string}  className  CSS classes
	 * @param {string}  html       Content, already escaped
	 * @param {Object}  attributes Attribute values, not escaped
	 * @param {boolean} isHidden   True inside a collapsed group
	 */
	function badgeHtml(className, html, attributes, isHidden) {
		var markup = '<span class="' + className + '"';

		Object.keys(attributes).forEach(function (name) {
			markup += ' ' + name + '="' + escapeHtml(attributes[name]) + '"';
		});

		return markup + (isHidden ? ' style="display:none"' : '') + '>' + html + '</span>';
	}

	/**
	 * "COND: 3". The prefix has its own element so that the Compact View can do without it.
	 */
	function conditionTextHtml(idText) {
		var parts = i18n.badgeCond.split('%s');

		return '<span class="gfcc-badge-prefix">' + escapeHtml(parts[0]) + '</span>' + escapeHtml(idText + (parts[1] || ''));
	}

	function buttonAttributes(attributes) {
		attributes.role = 'button';
		attributes.tabindex = '0';
		return attributes;
	}

	// Drawn inline: a separate image may be missing or blocked, and would leave no arrow at all.
	var ARROW_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="13 13 102 102" width="13" height="13" aria-hidden="true" focusable="false">' +
		'<path d="M13 32h19l7 13-7 12.5L25.5 45H13zM13 83.5h13L58 32h31.5V19.5l25.5 19-25.5 19V45H64L32 96H13zM58 70.5l6.5 13h25v-13l25.5 19-25.5 19V96H58l-7.5-13.5z"/></svg>';

	function separatorHtml(className, title, isCollapsed) {
		return badgeHtml(
			className + (isCollapsed ? ' collapsed' : ''),
			ARROW_SVG,
			buttonAttributes({ title: title, 'aria-label': title, 'aria-expanded': isCollapsed ? 'false' : 'true' })
		);
	}

	function getBadgesHtml(index, node) {
		var state = collapsed[node.id] || {};
		var isTraceable = node.usedBy.length > 0 || node.groups.length > 0;
		var idText = node.id === SUBMIT_ID ? i18n.badgeSubmit : format(i18n.badgeId, node.id);
		var html = badgeHtml(
			'gfcc-inline-field-id' + (isTraceable ? '' : ' not-traceable'),
			escapeHtml(idText),
			isTraceable ? buttonAttributes({ title: i18n.traceField }) : {}
		);

		// An arrow stays on the line of the first badge it introduces.
		function withArrow(side, arrowHtml, badges) {
			return badges.length ? '<span class="gfcc-badge-lead gfcc-badge-lead-' + side + '">' + arrowHtml + badges[0] + '</span>' + badges.slice(1).join('') : '';
		}

		// "Depends on" badges
		var dependsOn = [];

		node.groups.forEach(function (group) {
			var isAny = isAnyLogic(group.logic);
			var label = getTargetLabel(node, group.kind);
			var rules = getRules(group.logic);

			if (group.kind === 'next') {
				dependsOn.push(badgeHtml('gfcc-inline-field-id gfcc-logic-type-next', escapeHtml(i18n.badgeNext), { 'data-tooltip': label }, state.from));
			}

			rules.forEach(function (rule) {
				var tooltip = label + ' ' + getActionText(group.logic) + ' ' + getRuleText(index, rule);

				dependsOn.push(badgeHtml(
					'gfcc-cond-field-id' + (isAny ? ' gfcc-cond-field-id-any' : ''),
					conditionTextHtml(data.specialFields[rule.fieldId] || String(rule.fieldId)),
					buttonAttributes({ 'data-tooltip': tooltip, 'aria-label': tooltip, 'data-target-field-id': node.id, 'data-kind': group.kind }),
					state.from
				));
			});

			if (rules.length > 1) {
				dependsOn.push(badgeHtml(
					'gfcc-inline-field-id gfcc-logic-type-' + (isAny ? 'any' : 'all'),
					escapeHtml(isAny ? i18n.badgeAny : i18n.badgeAll),
					{ 'data-tooltip': isAny ? i18n.anyConditionCanBeMet : i18n.allConditionsMustBeMet },
					state.from
				));
			}

			if (group.kind !== 'next') {
				dependsOn.push(badgeHtml(
					'gfcc-copy-conditions-btn',
					escapeHtml(i18n.badgeCopy),
					buttonAttributes({ title: i18n.copyConditions, 'aria-label': i18n.copyConditions, 'data-field-id': node.id }),
					state.from
				));
			}
		});

		// "Used by" badges
		var usedBy = node.usages.map(function (usage) {
			var tooltip = i18n.usedAsConditionIn + ': ' + getTargetLabel(index.nodes[usage.id], usage.kind);
			var usageText = (usage.id === SUBMIT_ID ? i18n.badgeSubmit : usage.id) + (usage.kind === 'next' ? ' (' + i18n.badgeNext + ')' : '');

			return badgeHtml(
				'gfcc-cond-to-field-id',
				conditionTextHtml(usageText),
				buttonAttributes({ 'data-tooltip': tooltip, 'aria-label': tooltip, 'data-target-field-id': usage.id, 'data-kind': usage.kind }),
				state.to
			);
		});

		return html +
			withArrow('depends', separatorHtml('gfcc-cond-separator', i18n.hasConditionalLogic, state.from), dependsOn) +
			withArrow('used', separatorHtml('gfcc-cond-to-separator', i18n.usedInConditionalLogic, state.to), usedBy);
	}

	/**
	 * Refresh the badges of every field. Only the containers whose content changed are touched.
	 */
	function refreshBadges() {
		var index = buildIndex();

		index.order.forEach(function (id) {
			try {
				var container = getBadgeContainer(id);
				var html = container && getBadgesHtml(index, index.nodes[id]);

				if (container && container.gfccHtml !== html) {
					var focused = Array.prototype.indexOf.call(container.querySelectorAll('[role="button"]'), document.activeElement);

					container.innerHTML = html;
					container.gfccHtml = html;

					if (focused > -1) {
						var badge = container.querySelectorAll('[role="button"]')[focused];

						if (badge) {
							badge.focus();
						}
					}
				}
			} catch (error) {
				// One malformed field must not cost the others their badges.
				console.error('Gravity Forms Conditional Compass: field ' + id, error);
			}
		});
	}

	function scheduleRefresh() {
		clearTimeout(refreshTimer);
		refreshTimer = setTimeout(refreshBadges, REFRESH_DELAY);
	}

	/* ---------------------------------------------------------------------
	 * Conditional logic settings
	 * ------------------------------------------------------------------- */

	/**
	 * Get the active Gravity Forms conditional logic flyouts.
	 */
	function getLogicFlyouts() {
		return (window.GF_CONDITIONAL_INSTANCES_COLLECTION || []).filter(function (flyout) {
			return flyout && !flyout.deactivated;
		});
	}

	/**
	 * Close the open Gravity Forms flyouts. They trap the focus, and their keyboard handlers would
	 * outlive them if they were merely hidden.
	 */
	function closeLogicFlyouts() {
		getLogicFlyouts().forEach(function (flyout) {
			if (flyout.visible && flyout.hideFlyout && flyout.removeFocusFromFlyout) {
				flyout.hideFlyout();
				flyout.visible = false;
				flyout.removeFocusFromFlyout();
			}
		});
	}

	var settingsTimer = null;

	/**
	 * Select a field and open its conditional logic flyout.
	 *
	 * @param {string} id   Field ID
	 * @param {string} kind field, page, next or submit
	 */
	function openConditionalLogicSettings(id, kind) {
		var fieldElement = getFieldElement(id);

		if (!fieldElement) {
			return;
		}

		closeLogicFlyouts();

		// Setting that holds the "Configure" button, and flyout it opens.
		var target = {
			field: ['.conditional_logic_field_setting', '#conditional_logic_flyout_container'],
			page: ['.conditional_logic_page_setting', '#conditional_logic_flyout_container'],
			next: ['.conditional_logic_nextbutton_setting', '#conditional_logic_next_button_flyout_container'],
			submit: ['.conditional_logic_submit_setting', '#conditional_logic_submit_flyout_container']
		}[kind];

		$(fieldElement).trigger('click');

		// The settings panel is rendered asynchronously: wait for the button of this very field.
		var attempts = 0;

		clearInterval(settingsTimer);
		settingsTimer = setInterval(function () {
			var button = document.querySelector(target[0] + ' .conditional_logic_accordion__toggle_button');
			var isReady = button && button.offsetParent !== null;

			if (!isReady && ++attempts < 20) {
				return;
			}

			clearInterval(settingsTimer);

			if (!isReady) {
				return;
			}

			if (!document.querySelector(target[1] + '.anim-in-active')) {
				button.click();
			}

			button.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
		}, 150);
	}

	/* ---------------------------------------------------------------------
	 * Visual Trace
	 * ------------------------------------------------------------------- */

	var activeTrace = null;

	function fieldLinkHtml(id, labelHtml) {
		return '<span class="gfcc-vt-field-link" role="button" tabindex="0" data-target-field-id="' + escapeHtml(id) + '">' + labelHtml + '</span>';
	}

	/**
	 * "Name will be displayed if Job is Teacher AND Hobby is not empty", with links to the fields.
	 *
	 * @param {Object}      index  Form index
	 * @param {Object}      node   Field whose logic is described
	 * @param {string|null} usedId Only describe the rules that rely on this field
	 * @return {string} HTML
	 */
	function describeLogicHtml(index, node, usedId) {
		var sentences = [];

		node.groups.forEach(function (group) {
			var rules = getRules(group.logic).filter(function (rule) {
				return usedId === null || getRuleFieldId(rule) === usedId;
			});

			if (!rules.length) {
				return;
			}

			var parts = rules.map(function (rule) {
				var sourceId = getRuleFieldId(rule);
				var condition = getRuleCondition(rule);
				var labelHtml = '<strong>' + escapeHtml(getRuleSourceLabel(index, rule)) + '</strong>';

				return (index.nodes[sourceId] ? fieldLinkHtml(sourceId, labelHtml) : labelHtml) +
					' ' + escapeHtml(condition.operator) +
					(condition.value === '' ? '' : ' <strong>' + escapeHtml(condition.value) + '</strong>');
			});

			sentences.push(
				fieldLinkHtml(node.id, '<strong>' + escapeHtml(getTargetLabel(node, group.kind)) + '</strong>') +
				' ' + escapeHtml(getActionText(group.logic)) + ' ' + parts.join(escapeHtml(getConnector(group.logic)))
			);
		});

		return sentences.join('<br><br>');
	}

	function describeUsageHtml(index, node) {
		if (!node.usedBy.length) {
			return '';
		}

		return escapeHtml(i18n.isUsedByField) + node.usedBy.map(function (id) {
			return fieldLinkHtml(id, '<strong>' + escapeHtml(getNodeLabel(index.nodes[id])) + '</strong> (ID:' + escapeHtml(id) + ')');
		}).join(escapeHtml(i18n.andConnector));
	}

	/**
	 * Walk through a field, the fields it depends on, then the fields that depend on it.
	 *
	 * @param {number|string} fieldId Field ID, or "submit"
	 */
	function startVisualTrace(fieldId) {
		var index = buildIndex();
		var source = index.nodes[String(fieldId)];
		var driver = window.gfccDriver && window.gfccDriver.driver;

		if (!source) {
			return;
		}

		if (!driver) {
			console.error('Gravity Forms Conditional Compass: Driver.js is not loaded');
			return;
		}

		if (!source.usedBy.length && !source.groups.length) {
			showToast(i18n.notInAnyCondition);
			return;
		}

		var visited = {};
		var trace = [];

		function addStep(id, descriptionHtml) {
			if (!visited[id]) {
				visited[id] = true;
				trace.push({ node: index.nodes[id], descriptionHtml: descriptionHtml });
			}
		}

		addStep(source.id, [describeLogicHtml(index, source, null), describeUsageHtml(index, source)].filter(Boolean).join('<br><br>'));

		source.groups.forEach(function (group) {
			getRules(group.logic).forEach(function (rule) {
				var id = getRuleFieldId(rule);

				if (index.nodes[id]) {
					addStep(id, describeLogicHtml(index, source, id));
				}
			});
		});

		source.usedBy.forEach(function (id) {
			addStep(id, describeLogicHtml(index, index.nodes[id], source.id));
		});

		closeLogicFlyouts();

		if (activeTrace) {
			activeTrace.destroy();
		}

		// Driver.js writes the button and title texts as HTML.
		activeTrace = driver({
			showProgress: true,
			progressText: escapeHtml(i18n.progress),
			animate: true,
			allowClose: true,
			doneBtnText: escapeHtml(i18n.done),
			nextBtnText: escapeHtml(i18n.next),
			prevBtnText: escapeHtml(i18n.previous),
			showButtons: ['next', 'previous', 'close'],
			steps: trace.map(function (step, position) {
				var next = trace[position + 1];
				var previous = trace[position - 1];

				return {
					element: '#field_' + step.node.id,
					popover: {
						title: escapeHtml(getNodeLabel(step.node)),
						description: step.descriptionHtml,
						nextBtnText: next ? escapeHtml(getNodeLabel(next.node)) + ' →' : escapeHtml(i18n.done),
						prevBtnText: '← ' + escapeHtml(previous ? getNodeLabel(previous.node) : i18n.previous)
					}
				};
			}),
			onDestroyed: function () {
				activeTrace = null;
			}
		});

		activeTrace.drive();
	}

	window.startVisualTrace = startVisualTrace;

	/* ---------------------------------------------------------------------
	 * Copy / paste
	 * ------------------------------------------------------------------- */

	var closePasteModal = null;

	function showToast(message) {
		$('.gfcc-toast').remove();

		var $toast = $('<div class="gfcc-toast" role="status"></div>').text(message).appendTo('body');

		setTimeout(function () {
			$toast.remove();
		}, 2500);
	}

	function getConditionSummaryText(index, node) {
		return node.groups.filter(function (group) {
			return group.kind !== 'next';
		}).map(function (group) {
			return getActionText(group.logic) + ' ' + getRules(group.logic).map(function (rule) {
				return getRuleText(index, rule);
			}).join(getConnector(group.logic));
		}).join('');
	}

	/**
	 * Whether Gravity Forms offers conditional logic on a field. It does not on Hidden fields, for
	 * instance: rules pasted there could never be edited or removed from the editor.
	 */
	function supportsConditionalLogic(node) {
		var registry = window.fieldSettings;

		if (node.id === SUBMIT_ID || !registry) {
			return true;
		}

		var settings = [node.object.type, node.object.inputType].map(function (type) {
			return (type && registry[type]) || '';
		}).join(',');

		return settings === ',' || /conditional_logic_(field|page)_setting/.test(settings);
	}

	/**
	 * Write a copy of the conditions on the target fields, and tell Gravity Forms about it.
	 */
	function pasteConditions(conditions, targetIds) {
		var index = buildIndex();
		var pasted = 0;

		targetIds.forEach(function (id) {
			var node = index.nodes[id];

			if (!node) {
				return;
			}

			var previous = node.object.conditionalLogic;
			var logic = JSON.parse(JSON.stringify(conditions));

			logic.enabled = true;
			node.object.conditionalLogic = logic;
			pasted++;

			// Same signal as when a setting is changed by hand.
			if (id !== SUBMIT_ID && window.gform && window.gform.doAction) {
				window.gform.doAction('gform_post_set_field_property', 'conditionalLogic', node.object, logic, previous);
			}

			// The settings panel holds its own copy of the logic of the selected field, and would
			// write the old rules back at the next change.
			getLogicFlyouts().forEach(function (flyout) {
				if (String(flyout.fieldId) === id && flyout.objectType !== 'next_button' && flyout.getStateForField) {
					flyout.state = flyout.getStateForField(flyout.fieldId);
					flyout.renderSidebar();
				}
			});

			var compactIcon = document.getElementById('gfield_' + id + '-conditional-logic-icon');

			if (compactIcon) {
				compactIcon.style.display = 'block';
			}
		});

		refreshBadges();
		showToast(format(i18n.conditionsPasted, String(pasted)));
	}

	/**
	 * Copy the conditions of a field and let the user choose where to paste them.
	 */
	function openPasteModal(sourceId) {
		var index = buildIndex();
		var source = index.nodes[sourceId];
		var group = source && source.groups.filter(function (item) {
			return item.kind !== 'next';
		})[0];

		if (!group) {
			showToast(i18n.noConditionsToCopy);
			return;
		}

		if (closePasteModal) {
			closePasteModal(true);
		}

		var conditions = JSON.parse(JSON.stringify(group.logic));

		conditions.rules = getRules(conditions);

		var usedIds = conditions.rules.map(getRuleFieldId);

		closeLogicFlyouts();
		var lastClicked = null;

		// Gravity Forms has no conditional logic inside a Repeater, so nested fields are left out.
		var itemsHtml = index.order.filter(function (id) {
			return id !== sourceId && !index.nodes[id].isNested;
		}).map(function (id) {
			var node = index.nodes[id];
			var summary = getConditionSummaryText(index, node);
			var note = usedIds.indexOf(id) > -1
				? i18n.cannotDependOnItself
				: (supportsConditionalLogic(node) ? '' : i18n.noLogicOnThisField);
			var isDisabled = note !== '';
			var label = escapeHtml(getNodeLabel(node));

			return '<div class="gfcc-modal-field-item' + (isDisabled ? ' disabled' : '') + '" data-field-id="' + escapeHtml(id) + '">' +
				'<input type="checkbox" aria-label="' + label + ' (ID: ' + escapeHtml(id) + ')"' + (isDisabled ? ' disabled' : '') + ' />' +
				'<div class="gfcc-modal-field-label">' +
				'<span class="gfcc-modal-field-name">' + label + '</span>' +
				'<span class="gfcc-modal-field-id">(ID: ' + escapeHtml(id) + ')</span>' +
				(isDisabled ? '<span class="gfcc-modal-field-note">' + escapeHtml(note) + '</span>' : '') +
				(summary ? '<span class="gfcc-modal-field-cond">' + escapeHtml(summary) + '</span>' : '') +
				'</div></div>';
		}).join('');

		var $overlay = $('<div id="gfcc-modal-overlay"></div>');
		var $modal = $(
			'<div id="gfcc-modal" role="dialog" aria-modal="true" aria-labelledby="gfcc-modal-title">' +
			'<div class="gfcc-modal-header">' +
			'<h3 id="gfcc-modal-title">' + escapeHtml(format(i18n.selectFieldsToPaste, sourceId === SUBMIT_ID ? i18n.badgeSubmit : sourceId)) + '</h3>' +
			'<button class="gfcc-modal-close" type="button" aria-label="' + escapeHtml(i18n.close) + '">&times;</button>' +
			'</div>' +
			'<div class="gfcc-modal-toolbar">' +
			'<div class="gfcc-modal-search">' +
			'<input type="text" placeholder="' + escapeHtml(i18n.searchFields) + '" aria-label="' + escapeHtml(i18n.searchFields) + '" />' +
			'</div>' +
			'<div class="gform-toggle gform-toggle--theme-cosmos gform-toggle--label-right gform-toggle--size-s gfcc-modal-toggle">' +
			'<input class="gform-toggle__toggle gform-toggle__toggle--has-icons" id="gfcc-modal-hide-cond-toggle" type="checkbox">' +
			'<label class="gform-toggle__label" for="gfcc-modal-hide-cond-toggle">' + escapeHtml(i18n.hideConditionSummaries) + '</label>' +
			'</div>' +
			'</div>' +
			'<div class="gfcc-modal-list">' + itemsHtml + '</div>' +
			'<div class="gfcc-modal-footer">' +
			'<button class="gfcc-modal-btn gfcc-modal-cancel" type="button">' + escapeHtml(i18n.cancel) + '</button>' +
			'<button class="gfcc-modal-btn gfcc-modal-btn-primary" id="gfcc-paste-btn" type="button" disabled></button>' +
			'</div>' +
			'</div>'
		);

		var $pasteButton = $modal.find('#gfcc-paste-btn');

		function getItems() {
			return $modal.find('.gfcc-modal-field-item:not(.disabled)');
		}

		function select(item, isSelected) {
			$(item).toggleClass('selected', isSelected).find('input').prop('checked', isSelected);
		}

		function updatePasteButton() {
			var count = getItems().filter('.selected').length;

			$pasteButton.text(format(i18n.pasteConditionsTo, String(count))).prop('disabled', count === 0);
		}

		function close(isImmediate) {
			closePasteModal = null;
			document.removeEventListener('keydown', onKeydown, true);
			$modal.add($overlay).addClass('closing');

			if (isImmediate === true) {
				$modal.add($overlay).remove();
				return;
			}

			setTimeout(function () {
				$modal.add($overlay).remove();
			}, 190);

			// Look the badge up again: it may have been rendered anew in the meantime.
			var opener = document.querySelector('#field_' + sourceId + ' .gfcc-copy-conditions-btn[data-field-id="' + sourceId + '"]');

			if (opener) {
				opener.focus();
			}
		}

		function onKeydown(event) {
			if (event.key === 'Escape') {
				event.preventDefault();
				event.stopPropagation();
				close();
				return;
			}

			if (event.key !== 'Tab') {
				return;
			}

			// Keep the focus inside the dialog.
			var focusable = $modal.find('input, button').filter(':visible:enabled').get();
			var edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];

			if (document.activeElement === edge || !$modal[0].contains(document.activeElement)) {
				event.preventDefault();
				focusable[event.shiftKey ? focusable.length - 1 : 0].focus();
			}
		}

		// Every handler lives on the dialog itself and disappears with it.
		$modal.on('click', '.gfcc-modal-field-item:not(.disabled)', function (event) {
			var $visible = getItems().filter(':visible');
			var position = $visible.index(this);
			var from = lastClicked ? $visible.index(lastClicked) : -1;

			if (event.shiftKey && from > -1) {
				$visible.slice(Math.min(from, position), Math.max(from, position) + 1).each(function () {
					select(this, true);
				});
			} else {
				select(this, !$(this).hasClass('selected'));
			}

			lastClicked = this;
			updatePasteButton();
		});

		$modal.on('input', '.gfcc-modal-search input', function () {
			var query = this.value.trim().toLowerCase();

			$modal.find('.gfcc-modal-field-item').each(function () {
				$(this).toggle(this.textContent.toLowerCase().indexOf(query) > -1);
			});
		});

		$modal.on('change', '#gfcc-modal-hide-cond-toggle', function () {
			$modal.toggleClass('gfcc-hide-cond', this.checked);
		});

		$modal.on('click', '.gfcc-modal-close, .gfcc-modal-cancel', function () {
			close();
		});

		$overlay.on('click', function () {
			close();
		});

		$pasteButton.on('click', function () {
			var ids = getItems().filter('.selected').map(function () {
				return this.getAttribute('data-field-id');
			}).get();

			close();
			pasteConditions(conditions, ids);
		});

		updatePasteButton();
		$('body').append($overlay, $modal);
		document.addEventListener('keydown', onKeydown, true);
		closePasteModal = close;
		$modal.find('.gfcc-modal-search input').trigger('focus');
	}

	/* ---------------------------------------------------------------------
	 * Badge activation (mouse and keyboard)
	 * ------------------------------------------------------------------- */

	/**
	 * Run the action of a badge.
	 *
	 * @param {Element} target Event target
	 * @return {boolean} False when the target is not an active badge
	 */
	function activateBadge(target) {
		var link = target.closest('.gfcc-vt-field-link');

		if (link) {
			startVisualTrace(link.getAttribute('data-target-field-id'));
			return true;
		}

		var container = target.closest('.gfcc-field-badges');
		var badge = container && target.closest('[role="button"]');

		if (!badge || !container.contains(badge)) {
			return false;
		}

		var id = container.getAttribute('data-field-id');

		if (badge.matches('.gfcc-copy-conditions-btn')) {
			openPasteModal(id);
		} else if (badge.matches('.gfcc-cond-field-id, .gfcc-cond-to-field-id')) {
			openConditionalLogicSettings(badge.getAttribute('data-target-field-id'), badge.getAttribute('data-kind'));
		} else if (badge.matches('.gfcc-cond-separator, .gfcc-cond-to-separator')) {
			var side = badge.matches('.gfcc-cond-separator') ? 'from' : 'to';

			collapsed[id] = collapsed[id] || {};
			collapsed[id][side] = !collapsed[id][side];
			refreshBadges();
		} else {
			startVisualTrace(id);
		}

		return true;
	}

	// Capture phase: Gravity Forms stops the propagation of these events in several places.
	document.addEventListener('click', function (event) {
		if (event.target && event.target.closest && activateBadge(event.target)) {
			event.preventDefault();
			event.stopPropagation();
		}
	}, true);

	document.addEventListener('keydown', function (event) {
		if ((event.key === 'Enter' || event.key === ' ') && event.target && event.target.closest && activateBadge(event.target)) {
			event.preventDefault();
			event.stopPropagation();
		}
	}, true);

	/* ---------------------------------------------------------------------
	 * Editor Preferences
	 * ------------------------------------------------------------------- */

	var BODY_CLASSES = {
		hideFieldId: 'gfcc-hide-field-id-badges',
		hideDepends: 'gfcc-hide-cond-depends',
		hideUsed: 'gfcc-hide-cond-used',
		hideCopy: 'gfcc-hide-copy-badge'
	};

	function applyPreference(key, value) {
		data.preferences.values[key] = value;
		document.body.classList.toggle(BODY_CLASSES[key], value);
	}

	function savePreference(key, input) {
		var value = input.checked;

		applyPreference(key, value);

		$.post(data.preferences.ajaxUrl, {
			action: 'gfcc_save_editor_setting',
			nonce: data.preferences.nonce,
			setting: data.preferences.metaKeys[key],
			value: value ? 1 : 0
		}).fail(function () {
			input.checked = !value;
			applyPreference(key, !value);
			showToast(data.preferences.saveFailed);
		});
	}

	/**
	 * Find the content of the Editor Preferences dialog. The editor holds several dialogs of the
	 * same kind (Embed, for instance), so look for the one with the Compact View toggle.
	 */
	function findPreferencesDialog() {
		var nativeToggle = document.getElementById('editor-button-flyout-toggle-compact');

		return nativeToggle && nativeToggle.closest('[data-js="gform-dialog-content"]');
	}

	function injectPreferences(dialog) {
		if (dialog.querySelector('.gfcc-flyout-separator')) {
			return;
		}

		var $section = $('<div class="gfcc-flyout-separator"><strong>Conditional Compass</strong></div>').appendTo(dialog);

		Object.keys(BODY_CLASSES).forEach(function (key) {
			var id = 'gfcc-toggle-' + key;

			// Same markup as the native Toggle component, so it gets the native look.
			$('<div class="gform-toggle gform-toggle--theme-cosmos gform-toggle--label-right gform-toggle--size-s gfcc-flyout-toggle"></div>')
				.append($('<input type="checkbox" class="gform-toggle__toggle gform-toggle__toggle--has-icons gfcc-setting-toggle">').attr({ id: id, 'data-setting': data.preferences.metaKeys[key] }).prop('checked', data.preferences.values[key]))
				.append($('<label class="gform-toggle__label"></label>').attr('for', id).text(i18n[key]))
				.appendTo($section)
				.find('input')
				.on('change', function () {
					savePreference(key, this);
				});
		});
	}

	function initPreferences() {
		Object.keys(BODY_CLASSES).forEach(function (key) {
			applyPreference(key, !!data.preferences.values[key]);
		});

		// Gravity Forms builds the dialog asynchronously.
		var attempts = 0;
		var timer = setInterval(function () {
			var dialog = findPreferencesDialog();

			if (dialog) {
				injectPreferences(dialog);
			}

			if (dialog || ++attempts > 50) {
				clearInterval(timer);
			}
		}, 200);

		document.addEventListener('click', function (event) {
			if (event.target && event.target.closest && event.target.closest('[data-js="editor-flyout-trigger"]')) {
				setTimeout(function () {
					var dialog = findPreferencesDialog();

					if (dialog) {
						injectPreferences(dialog);
					}
				}, 0);
			}
		}, true);
	}

	/* ---------------------------------------------------------------------
	 * Live updates
	 * ------------------------------------------------------------------- */

	function initLiveUpdates() {
		// Gravity Forms writes rule changes straight to the form object, without firing any hook:
		// watch the conditional logic controls themselves.
		['change', 'click'].forEach(function (type) {
			document.addEventListener(type, function (event) {
				if (event.target && event.target.closest && event.target.closest('[class*="conditional_logic"], [id*="conditional_logic"]')) {
					scheduleRefresh();
				}
			}, true);
		});

		$(document).on('gform_load_field_settings gform_field_added gform_field_deleted', scheduleRefresh);

		if (window.gform && window.gform.addAction) {
			['gform_field_duplicated', 'gform_after_refresh_field_preview', 'gform_after_change_input_type'].forEach(function (hook) {
				window.gform.addAction(hook, function () {
					scheduleRefresh();
				});
			});

			window.gform.addAction('gform_post_set_field_property', function (property) {
				if (['conditionalLogic', 'enableConditionalLogic', 'nextButton', 'label', 'adminLabel', 'inputs'].indexOf(property) > -1) {
					scheduleRefresh();
				}
			});
		}

		$(document).on('input change', '#submit_text', function () {
			setTimeout(scheduleRefresh, 0);
		});

		// Anything that re-renders fields: saving, dragging, other add-ons.
		var fields = document.getElementById('gform_fields');

		if (fields && window.MutationObserver) {
			new MutationObserver(function (mutations) {
				var isForeign = mutations.some(function (mutation) {
					var isOurs = mutation.target.closest && mutation.target.closest('.gfcc-field-badges');

					return !isOurs && Array.prototype.some.call(mutation.addedNodes, function (added) {
						return added.nodeType === 1 && !added.classList.contains('gfcc-field-badges');
					});
				});

				if (isForeign) {
					scheduleRefresh();
				}
			}).observe(fields, { childList: true, subtree: true });
		}
	}

	$(function () {
		// The form object is printed in the footer: wait for it rather than trust a fixed delay.
		var attempts = 0;
		var timer = setInterval(function () {
			var isReady = window.form && document.getElementById('gform_fields');

			if (!isReady && ++attempts < 100) {
				return;
			}

			clearInterval(timer);

			if (isReady) {
				refreshBadges();
				initLiveUpdates();
				initPreferences();
			}
		}, 100);
	});

})(jQuery);
