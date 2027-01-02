window.__ModuleLoader__.load({
  id: 'dsh-unfocused-alert',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useId, useRef, useState, useSyncExternalStore } = React;

    const NS = 'dsh-unfocused-alert';
    const ENTRY_ID = 'dsh-unfocused-alert';
    const ROW_KEY = `${NS}#${ENTRY_ID}`;
    const DEFAULT_SETTINGS = Object.freeze({
      chooseOption: true,
      answerQuestion: true,
      approval: true,
      planReview: true,
      networkDisconnected: true,
      networkTimeout: true,
      taskError: true,
      taskComplete: true,
      taskbar: true,
      windowsNotification: true,
    });

    const DELIVERY_FIELDS = [
      { key: 'taskbar' },
      { key: 'windowsNotification' },
    ];
    const TYPE_FIELDS = [
      { key: 'chooseOption' },
      { key: 'answerQuestion' },
      { key: 'approval' },
      { key: 'planReview' },
      { key: 'networkDisconnected' },
      { key: 'networkTimeout' },
      { key: 'taskError' },
      { key: 'taskComplete' },
    ];

    const en = {
      summary: 'Choose which reminders to show and how to show them.',
      delivery: 'Delivery',
      types: 'Reminder types',
      taskbar: 'Taskbar flashing',
      taskbarHint: 'Flash the DSH taskbar button and overlay a red exclamation badge while DSH is not in the foreground.',
      windowsNotification: 'Windows notifications',
      windowsNotificationHint: 'Show a Windows notification with the reminder type and its details.',
      chooseOption: 'Choose an option',
      chooseOptionHint: 'When a question offers options for you to choose from.',
      answerQuestion: 'Answer a question',
      answerQuestionHint: 'When DSH needs you to type an answer.',
      approval: 'Permission request',
      approvalHint: 'When a tool or computer action asks for authorization.',
      planReview: 'Plan review',
      planReviewHint: 'When plan mode asks you to confirm or revise a plan.',
      networkDisconnected: 'Network disconnected',
      networkDisconnectedHint: 'When a model request loses its connection, cannot connect, or the network is unavailable.',
      networkTimeout: 'Network timed out',
      networkTimeoutHint: 'When a model request or connection times out.',
      taskError: 'Task error',
      taskErrorHint: 'When a task fails during a model request, an execution step, or background recovery.',
      taskComplete: 'Task completed',
      taskCompleteHint: 'Sends a Windows notification with the session title when a task finishes successfully. This reminder never flashes the taskbar.',
      saveHint: 'Changes are saved and applied immediately.',
      saving: 'Saving…',
      saved: 'Saved',
      saveFailed: 'The settings could not be saved. Please try again.',
      loading: 'Loading settings…',
      unavailable: 'These settings are unavailable because the plugin is not loaded.',
      readOnly: 'This profile stores settings read-only.',
      warningChannels: 'Taskbar flashing and Windows notifications are both off, so no reminders will appear.',
      warningTypes: 'All reminder types are off, so no reminders will appear.',
      warningTaskComplete: 'Task-completed reminders use Windows notifications only, but Windows notifications are off, so they will not appear.',
    };

    const zh = {
      summary: '选择要显示的提醒类型，以及任务栏闪烁和 Windows 通知。',
      delivery: '提醒方式',
      types: '提醒类型',
      taskbar: '任务栏闪烁',
      taskbarHint: 'DSH 不在前台时，闪烁任务栏按钮并叠加红色感叹号徽标。',
      windowsNotification: 'Windows 通知',
      windowsNotificationHint: '发送包含提醒类型和具体内容的 Windows 通知。',
      chooseOption: '选择选项',
      chooseOptionHint: '问题提供选项，需要你做出选择时。',
      answerQuestion: '回答问题',
      answerQuestionHint: 'DSH 需要你输入回答时。',
      approval: '请求授权',
      approvalHint: '工具或电脑操作申请授权时。',
      planReview: '计划确认',
      planReviewHint: '计划模式请你确认或修改计划时。',
      networkDisconnected: '网络断开',
      networkDisconnectedHint: '模型请求连接中断、无法连接或网络不可用时。',
      networkTimeout: '网络超时',
      networkTimeoutHint: '模型请求或连接超时时。',
      taskError: '任务出错',
      taskErrorHint: '任务在模型请求、执行步骤或后台恢复时出错。',
      taskComplete: '任务完成',
      taskCompleteHint: '任务成功完成后发送包含会话标题的 Windows 通知；此提醒不会闪烁任务栏。',
      saveHint: '切换后立即保存并生效。',
      saving: '正在保存…',
      saved: '已保存',
      saveFailed: '设置保存失败，请重试。',
      loading: '正在读取设置…',
      unavailable: '当前无法读取设置，因为插件未加载。',
      readOnly: '当前配置为只读，无法保存更改。',
      warningChannels: '任务栏闪烁和 Windows 通知都已关闭，因此不会显示任何提醒。',
      warningTypes: '所有提醒类型都已关闭，因此不会显示任何提醒。',
      warningTaskComplete: '任务完成提醒只通过 Windows 通知发送，但当前 Windows 通知已关闭，因此不会显示。',
    };

    const STYLES = `
      .dsh-ua-form {
        display: flex;
        flex-direction: column;
        gap: 22px;
        width: 100%;
        min-width: 0;
        box-sizing: border-box;
        color: var(--dsw-alias-label-primary);
      }
      .dsh-ua-section {
        display: flex;
        flex-direction: column;
        gap: 8px;
        min-width: 0;
      }
      .dsh-ua-heading {
        margin: 0;
        font-size: 12px;
        font-weight: 600;
        line-height: 1.5;
        color: var(--dsw-alias-label-secondary);
      }
      .dsh-ua-list {
        margin: 0;
        padding: 0;
        list-style: none;
        border-top: 0.5px solid var(--dsw-alias-border-l2);
      }
      .dsh-ua-row {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        padding: 12px 0;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2);
      }
      .dsh-ua-copy {
        flex: 1;
        min-width: 0;
      }
      .dsh-ua-label {
        display: block;
        font-size: 13px;
        font-weight: 500;
        line-height: 1.5;
        color: var(--dsw-alias-label-primary);
      }
      .dsh-ua-hint {
        margin: 2px 0 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--dsw-alias-label-tertiary);
        overflow-wrap: anywhere;
      }
      .dsh-ua-switch {
        box-sizing: border-box;
        position: relative;
        flex: 0 0 auto;
        width: 36px;
        height: 20px;
        margin-top: 1px;
        padding: 2px;
        border: 0;
        border-radius: 999px;
        background: var(--dsw-alias-border-l3);
        cursor: pointer;
        transition: background 120ms ease;
      }
      .dsh-ua-switch[aria-checked='true'] {
        background: var(--dsw-alias-brand-primary);
      }
      .dsh-ua-switch:disabled {
        cursor: default;
        opacity: 0.5;
      }
      .dsh-ua-switch:focus-visible {
        outline: 2px solid var(--dsw-focus-ring-color, var(--dsw-alias-brand-primary));
        outline-offset: 2px;
      }
      .dsh-ua-thumb {
        display: block;
        width: 16px;
        height: 16px;
        border-radius: 50%;
        background: var(--dsw-alias-label-primary-foreground);
        transition: transform 120ms ease;
      }
      .dsh-ua-switch[aria-checked='false'] .dsh-ua-thumb {
        background: var(--dsw-alias-switch-thumb);
      }
      .dsh-ua-switch[aria-checked='true'] .dsh-ua-thumb {
        transform: translateX(16px);
      }
      .dsh-ua-warning {
        margin: 0;
        padding: 10px 12px;
        border: 0.5px solid var(--dsw-alias-border-l1);
        border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-state-warn-primary);
        font-size: 12px;
        line-height: 1.5;
      }
      .dsh-ua-status {
        min-height: 18px;
        margin: 0;
        font-size: 12px;
        line-height: 1.5;
        color: var(--dsw-alias-label-tertiary);
      }
      .dsh-ua-status[data-tone='error'] {
        color: var(--dsw-alias-state-error-primary);
      }
      @media (prefers-reduced-motion: reduce) {
        .dsh-ua-switch,
        .dsh-ua-thumb {
          transition: none;
        }
      }
    `;

    function settingValue(values, key) {
      const value = values?.[key];
      return typeof value === 'boolean' ? value : DEFAULT_SETTINGS[key];
    }

    function createSettingsPage(form) {
      const subscribe = listener => form.subscribe(listener);
      const getSnapshot = () => form.getSnapshot();

      return function SettingsPage(props) {
        const { t, view } = props;
        const state = useSyncExternalStore(subscribe, getSnapshot);
        const id = useId();
        const busy = useRef(false);
        const [pending, setPending] = useState(null);
        const [feedback, setFeedback] = useState('idle');

        if (view === 'summary') return t('summary');

        if (state.status !== 'ready') {
          const message = state.status === 'unavailable' ? t('unavailable') : t('loading');
          return h('div', { className: 'dsh-ua-form' },
            h('style', null, STYLES),
            h('p', { className: 'dsh-ua-status', role: 'status' }, message),
          );
        }

        async function toggle(key) {
          if (busy.current || !state.writable) return;
          busy.current = true;
          setPending(key);
          setFeedback('idle');
          try {
            const accepted = await form.mutate([{
              op: 'set',
              path: [key],
              value: !settingValue(state.value, key),
            }]);
            setFeedback(accepted ? 'saved' : 'failed');
          } catch {
            setFeedback('failed');
          } finally {
            busy.current = false;
            setPending(null);
          }
        }

        const disabled = !state.writable || pending !== null;
        const warnings = [];
        const channelsOff = !settingValue(state.value, 'taskbar') && !settingValue(state.value, 'windowsNotification');
        const allTypesOff = TYPE_FIELDS.every(field => !settingValue(state.value, field.key));
        if (channelsOff) {
          warnings.push(t('warningChannels'));
        }
        if (allTypesOff) {
          warnings.push(t('warningTypes'));
        }
        if (!channelsOff && !allTypesOff && settingValue(state.value, 'taskComplete') && !settingValue(state.value, 'windowsNotification')) {
          warnings.push(t('warningTaskComplete'));
        }

        let status = t('saveHint');
        let tone;
        if (!state.writable) {
          status = t('readOnly');
        } else if (pending !== null) {
          status = t('saving');
        } else if (feedback === 'failed') {
          status = t('saveFailed');
          tone = 'error';
        } else if (feedback === 'saved') {
          status = t('saved');
        }

        function renderFields(fields) {
          return h('ul', { className: 'dsh-ua-list' }, fields.map(field => {
            const labelId = `${id}-${field.key}-label`;
            const hintId = `${id}-${field.key}-hint`;
            return h('li', { key: field.key, className: 'dsh-ua-row', 'data-field': field.key }, [
              h('div', { key: 'copy', className: 'dsh-ua-copy' }, [
                h('span', { key: 'label', id: labelId, className: 'dsh-ua-label' }, t(field.key)),
                h('p', { key: 'hint', id: hintId, className: 'dsh-ua-hint' }, t(`${field.key}Hint`)),
              ]),
              h('button', {
                key: 'switch',
                type: 'button',
                role: 'switch',
                className: 'dsh-ua-switch',
                'aria-checked': settingValue(state.value, field.key),
                'aria-labelledby': labelId,
                'aria-describedby': hintId,
                'data-control': field.key,
                disabled,
                onClick: () => { void toggle(field.key); },
              }, h('span', { className: 'dsh-ua-thumb', 'aria-hidden': true })),
            ]);
          }));
        }

        return h('div', {
          className: 'dsh-ua-form',
          'aria-busy': pending !== null,
          'data-dsh-unfocused-alert-settings': '',
        }, [
          h('style', { key: 'styles' }, STYLES),
          h('section', { key: 'delivery', className: 'dsh-ua-section' }, [
            h('h4', { key: 'heading', className: 'dsh-ua-heading' }, t('delivery')),
            h('div', { key: 'fields' }, renderFields(DELIVERY_FIELDS)),
          ]),
          h('section', { key: 'types', className: 'dsh-ua-section' }, [
            h('h4', { key: 'heading', className: 'dsh-ua-heading' }, t('types')),
            h('div', { key: 'fields' }, renderFields(TYPE_FIELDS)),
          ]),
          ...warnings.map((warning, index) => h('p', {
            key: `warning-${index}`,
            className: 'dsh-ua-warning',
            role: 'status',
          }, warning)),
          h('p', {
            key: 'status',
            className: 'dsh-ua-status',
            role: 'status',
            'aria-live': 'polite',
            ...(tone === undefined ? {} : { 'data-tone': tone }),
          }, status),
        ]);
      };
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        const form = ctx.configForms.get(ENTRY_ID);
        const SettingsPage = createSettingsPage(form);
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'dsh-unfocused-alert: settings copy');
        ctx.effect(() => ctx.configForms.whileServed([ENTRY_ID], () => ctx.slots.inject('plugins.row.config', () => ctx.slots.register({
          name: 'plugins.row.config',
          key: ROW_KEY,
          locale: NS,
        }, SettingsPage))), 'dsh-unfocused-alert: settings page');
      },
    };
  },
});
