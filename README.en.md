# Attention notifier

[简体中文](README.md) | **English**

This Windows-only DSH desktop plugin reminds you when DSH is not in the foreground, using taskbar flashing, Windows notifications, or both according to your settings to get your attention for tasks that need a response or have failed; it also sends a Windows notification when a task finishes successfully.

When you start a task that needs to wait in DSH and switch to another window, the model may need you to answer a question, choose an option, confirm a plan, or authorize a tool call. The task may also hit a network outage, a timeout, or an execution failure. The plugin alerts you at those moments and when a task finishes successfully, but it never acts on your behalf or changes the outcome of the task.

## Key features

- **Alerts only while you are away**: It stays quiet while DSH is in the foreground. Once you switch to another window, it gets your attention only for enabled reminders and through the delivery methods you chose.
- **Specific reminders**: Windows notifications state the reminder type and include the question, options, tool name, authorization reason, or error information instead of only saying that something needs attention.
- **Configurable types and delivery**: Eight reminder types, taskbar flashing, and Windows notifications can each be switched on or off. Everything is enabled by default. Task-completed reminders use Windows notifications only and never flash the taskbar.
- **No interruption to typing**: It never switches windows, steals foreground focus, chooses an option, submits an answer, or approves a request for you.

## Installation

### Requirements

- Windows 10/11 desktop.
- The plugin declares DSH `^0.4.0-rc.2` and Node.js `>=20`.
- It uses the built-in Windows PowerShell 5.1 and Windows notification components, so no extra programs are required.

### Steps

Add this repository on DSH's Plugins page, or run:

```powershell
dsh plugin add github:YatsarSelah/dsh-unfocused-alert
```

After enabling it, all reminder types, taskbar flashing, and Windows notifications are on by default, so no initial configuration is needed. Reminders are sent only by the Windows desktop app; the plugin stays inactive on other platforms.

### Install from a local checkout

When DSH loads this repository through a local directory link (`link:`), it uses the dependencies already present in the checkout and does not install them for you. On first use, or after dependencies change, run this in the plugin directory:

```powershell
pnpm install
```

Then re-enable the plugin or restart DSH. The repository's `pnpm-workspace.yaml` selects a flat dependency layout so transitive dependencies resolve correctly through a local link on Windows. A GitHub installation lets DSH install the dependencies declared in `package.json`, so this manual step is not needed.

## Configuration

Open **Attention notifier** on DSH's Plugins page, then select its component row to open the settings page. The settings page is available in Simplified Chinese and English. Switching any option is saved immediately by DSH and takes effect without restarting the plugin. If you edit configuration manually, the fields and defaults are listed below.

### Delivery

| Option | Config field | Default | Effect |
| --- | --- | --- | --- |
| Taskbar flashing | `taskbar` | On | Flashes the taskbar button and overlays a red exclamation-mark badge while DSH is not in the foreground. |
| Windows notifications | `windowsNotification` | On | Sends a Windows notification containing the reminder type and its details. |

### Reminder types

| Option | Config field | Default | Effect |
| --- | --- | --- | --- |
| Choose an option | `chooseOption` | On | A question offers options for you to choose from. |
| Answer a question | `answerQuestion` | On | DSH needs you to type an answer. |
| Permission request | `approval` | On | A tool or computer action asks for authorization. |
| Plan review | `planReview` | On | Plan mode asks you to confirm or revise a plan. |
| Network disconnected | `networkDisconnected` | On | A model request loses its connection, cannot connect, or the network is unavailable. |
| Network timed out | `networkTimeout` | On | A model request or connection times out. |
| Task error | `taskError` | On | A task fails during a model request, an execution step, or background recovery. |
| Task completed | `taskComplete` | On | Sends a Windows notification when a task finishes successfully; uses notifications only and never flashes the taskbar. |

Reminder types decide whether an event should alert you; delivery options decide how. For example, with only **Taskbar flashing** and **Network timed out** enabled, the taskbar flashes only when a model request times out while DSH is not in the foreground. Regular reminders need at least one enabled delivery method; task-completed reminders use Windows notifications only, so Windows notifications must be enabled (the Taskbar flashing switch has no effect on them). If all reminder types are off, or both taskbar flashing and Windows notifications are off, no reminders are shown.

If you turn off taskbar flashing or a reminder type, any related flashing in progress stops and its badge is cleared. Windows notifications already shown are not removed. The settings page shows a notice when all reminder types or both delivery methods are off, or when task-completed reminders are enabled while Windows notifications are off.

## Reminder types

Each reminder type can be switched on or off independently on the settings page.

| Reminder type | When it appears | What the reminder includes |
| --- | --- | --- |
| Choose an option | `ask_user_question` presents options for you to choose from. | The question text and option labels. |
| Answer a question | `ask_user_question` requires you to type an answer. | The question text. |
| Permission request | A tool or computer action requests authorization. | The tool name and the reason or description for the request; if none is given, it identifies which tool is requesting permission. |
| Plan review | Plan mode asks you to confirm or revise the plan. | The question text and the plan summary or description, when available. |
| Network disconnected | A model request hits a network outage, a dropped connection, or cannot connect. | The error message, error code (if any), and request context (if any). |
| Network timed out | A model request or connection times out. | The error message, error code (if any), and request context (if any). |
| Task error | A task fails during a model request, an execution step, or background recovery. | The error message and any related error details available. |
| Task completed | A top-level DSH session finishes a turn successfully (`turn/end` with reason `completed`). | The session title and a message that the task completed successfully, without the full answer text. |

The request content or error information determines the specific reminder type. If one request contains several questions, they are combined into a single reminder.

Task-completed reminders fire only when a top-level session turn ends successfully with `completed`. Turns that fail, are cancelled or interrupted, hit the output-token limit, or are waiting for input do not trigger one, and subagent sessions do not produce separate completion reminders. This reminder sends a Windows notification only and never flashes the taskbar.

## Notification content and frequency

- When Windows notifications are enabled, titles use the format `DSH · <reminder type>`, and the body states the reminder type first, followed by the specific content. Long content is truncated; the entire body is limited to 1800 characters.
- When Windows notifications are enabled, a task-completed reminder uses the title `DSH · 任务完成`; its body shows the session title first, then says the task finished successfully and suggests returning to DSH to view the result. If the session has no title yet, it displays `未命名会话`. It never flashes the taskbar and is unaffected by the Taskbar flashing switch.
- Each trigger produces at most one reminder. When one request contains several questions, the Windows notification lists at most the first 6 questions and up to 12 options per question; return to DSH to see anything beyond that.
- When network reminder types are enabled, network errors in the same session are notified at most once every 60 seconds, preventing a stream of notifications during automatic model retries.
- Other repeated errors are also deduplicated for a short period: `agent/error` and `api-session/error` each suppress a repeated error with the same session and content for 5 seconds. A same-session `api-session/error` arriving within 1.5 seconds after `agent/error` is skipped as the same failure, so one failure does not produce two notifications.

## Taskbar and notification behavior

- Reminders appear only when DSH is not in the foreground, the reminder type is enabled, and the delivery method required by that type is enabled. The plugin treats DSH as being in the foreground when the foreground window belongs to the DSH desktop process.
- Taskbar flashing and Windows notifications are independent: regular reminders can use only flashing, only notifications, or both; task-completed reminders always use Windows notifications only and never flash the taskbar.
- When taskbar flashing is enabled and DSH has a taskbar button, the plugin uses Windows' native `FlashWindowEx` to flash that button and overlays a red exclamation-mark badge on its icon.
- Flashing continues until DSH returns to the foreground, the window is hidden to the system tray (no visible taskbar window remains), the alert reaches its 15-minute limit, DSH exits, or the plugin is disabled or uninstalled. Flashing then stops and the red badge is cleared.
- When DSH has no taskbar button (for example, it is hidden in the system tray), it does not flash. If Windows notifications are enabled, a notification is still sent; if only taskbar flashing is enabled, that reminder has no visible effect.
- Reminders never switch windows, steal focus, or answer on your behalf.

## How it works

- The host plugin observes the `user-questions/request`, `approval/request`, `agent/request-finish`, `agent/error`, and `api-session/error` events, plus successful top-level `turn/end` records in `session/event`, read-only. It neither consumes these events nor changes their results.
- For each reminder, the plugin starts a windowless Windows PowerShell 5.1 helper process for the bundled `notify.ps1`. The reminder content and the enabled delivery methods are passed through standard input, so no console window flashes on screen. No helper is started when the reminder type is disabled or has no enabled delivery method it can use.
- The helper uses Win32 taskbar interfaces and Windows Runtime notification APIs for flashing, the badge, and the notification as needed. When taskbar flashing is enabled, it stays running until one of the stop conditions above is met or it receives a stop signal from the plugin; when only Windows notifications are enabled, it can exit after showing the notification.
- These configuration fields are live. Changes do not require reloading the plugin. Turning off taskbar flashing or a reminder type sends a stop signal to running helper processes so they stop flashing, clear the badge, and exit.
- Notifications use the `dshDesktopAppId` registered by the DSH desktop installation. The plugin reads it from the installation manifest (currently `com.deepseek.dsh`) and falls back to that value when the manifest cannot be found, so notifications appear to come from DSH.

## Privacy and permissions

- The plugin reads only the local information needed for reminders: question, permission-request, error content, task-completion signals, and session titles, plus the app identity from the desktop installation manifest. This text is used only to build notifications on this computer and is not sent anywhere else.
- The plugin makes no network requests, does not write to DSH sessions, and does not store credentials or session content. Reminder switches are stored by DSH's configuration system; the plugin does not create a separate configuration file.
- The plugin does not modify DSH permissions, approval policies, or task outcomes, and it never automatically chooses options, submits answers, approves requests, or retries requests.
- The plugin uses a one-time stop-signal file in the system temporary directory to end taskbar flashing and removes it when the helper exits.

## Limitations

- Only the Windows 10/11 desktop app is supported; the plugin does not activate on other platforms.
- Windows may not display notifications when notifications for Windows or DSH are disabled, Focus Assist / Do Not Disturb is on, the screen is locked, or the system notification service is unavailable.
- Windows notifications rely on the app identity registered during desktop installation; notifications may not appear for non-desktop installations that lack that identity.
- Taskbar flashing requires DSH to have a visible taskbar button; there is no flashing while it is hidden in the system tray.
- Task-completed reminders use Windows notifications only and cover successful top-level session turns only; failed, cancelled, interrupted, waiting, or subagent turns do not trigger them. Turning off Windows notifications also suppresses task-completed reminders.
- The settings page provides Chinese and English copy; other interface languages fall back to English. Built-in Windows notification titles, reminder types, field labels, and default messages are currently in Chinese. Multilingual display text in questions and permission requests prefers Chinese, then English, then the first available text.

## Troubleshooting

If you do not see a reminder after enabling the plugin, check the following in order:

1. Confirm that DSH is running as the Windows 10/11 desktop app and that the plugin is enabled.
2. Open the plugin's settings page and confirm that the reminder type you want is enabled and that its required delivery method is enabled: regular reminders can use taskbar flashing or Windows notifications, while task-completed reminders require Windows notifications.
3. Confirm that DSH is actually not in the foreground. The plugin stays silent while DSH is in the foreground.
4. If no task-completed reminder appears, confirm that the turn ended successfully rather than failing, being cancelled or interrupted, or waiting for input; subagent sessions do not trigger this reminder separately.
5. If Windows notifications are enabled but still do not appear, check that Windows allows DSH to send notifications, that Focus Assist / Do Not Disturb is off, and that the system notification service is working.
6. If taskbar flashing is enabled but you see no flashing, check whether DSH has a visible taskbar button. It does not flash while hidden in the tray; enable Windows notifications as an alternative.
7. If automatic retries do not produce new notifications, that is expected during the 60-second cooldown.
8. If notifications still do not appear, look for `dsh-unfocused-alert` warnings in the DSH logs; failures to start the helper are recorded there.

## Disabling and uninstalling

Disable or uninstall the plugin on DSH's Plugins page to stop reminders. When you disable or uninstall it, any running helper receives a stop signal, stops flashing, and clears the red badge. The helper also exits on its own when DSH exits. Reminder switches are stored and managed by DSH's configuration system; the plugin does not create its own configuration file.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
