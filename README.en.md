# Attention notifier

[简体中文](README.md) | **English**

This Windows-only DSH desktop plugin uses taskbar flashing and Windows notifications to remind you to come back and handle tasks when DSH is not in the foreground.

When you start a task that needs to wait in DSH and switch to another window, the model may need you to answer a question, choose an option, confirm a plan, or authorize a tool call. The task may also hit a network outage, a timeout, or an execution failure. The plugin alerts you at those moments, but it never acts on your behalf or changes the outcome of the task.

## Key features

- **Alerts only while you are away**: It stays quiet while DSH is in the foreground. Once you switch to another window, it gets your attention through the taskbar and a Windows notification.
- **Specific reminders**: Notifications state the reminder type and include the question, options, tool name, authorization reason, or error information instead of only saying that something needs attention.
- **No interruption to typing**: It never switches windows, steals foreground focus, chooses an option, submits an answer, or approves a request for you.
- **Works as soon as it is enabled**: No extra configuration or always-on window is required. It runs only in the Windows desktop app.

## Installation

### Requirements

- Windows 10/11 desktop.
- The plugin declares DSH `^0.4.0-rc.1` and Node.js `>=20`.
- It uses the built-in Windows PowerShell 5.1 and Windows notification components, so no extra programs are required.

### Steps

Add this repository on DSH's Plugins page, or run:

```powershell
dsh plugin add github:YatsarSelah/dsh-unfocused-alert
```

No additional configuration is required after enabling it. Reminders are sent only by the Windows desktop app; the plugin stays inactive on other platforms.

## Reminder types

| Reminder type | When it appears | What the notification includes |
| --- | --- | --- |
| Choose an option | `ask_user_question` presents options for you to choose from. | The question text and option labels. |
| Answer a question | `ask_user_question` requires you to type an answer. | The question text. |
| Permission request | A tool or computer action requests authorization. | The tool name and the reason or description for the request; if none is given, it identifies which tool is requesting permission. |
| Plan review | Plan mode asks you to confirm or revise the plan. | The question text and the plan summary or description, when available. |
| Network disconnected / Network timed out | A model request hits a network outage, a dropped connection, a timeout, or a similar problem. | The error message, error code (if any), and request context (if any). |
| Task error | A task fails during a model request, an execution step, or background recovery. | The error message and any related error details available. |

The request content determines the specific reminder type. If one request contains several questions, they are combined into a single notification.

## Notification content and frequency

- Titles use the format `DSH · <reminder type>`, and the body states the reminder type first, followed by the specific content. Long content is truncated; the entire body is limited to 1800 characters.
- Each trigger sends only one notification. When one request contains several questions, the notification lists at most the first 6 questions and up to 12 options per question; return to DSH to see anything beyond that.
- Network errors in the same session are notified at most once every 60 seconds, preventing a stream of notifications during automatic model retries.
- Other repeated errors are also deduplicated for a short period: `agent/error` and `api-session/error` each suppress a repeated error with the same session and content for 5 seconds. A same-session `api-session/error` arriving within 1.5 seconds after `agent/error` is skipped as the same failure, so one failure does not produce two notifications.

## Taskbar and notification behavior

- Reminders are sent only while DSH is not in the foreground. The plugin treats DSH as being in the foreground when the foreground window belongs to the DSH desktop process.
- When DSH has a taskbar button, the plugin uses Windows' native `FlashWindowEx` to flash that button and overlays a red exclamation-mark badge on its icon.
- Flashing continues until DSH returns to the foreground, the window is hidden to the system tray (no visible taskbar window remains), the alert reaches its 15-minute limit, DSH exits, or the plugin is disabled or uninstalled. Flashing then stops and the red badge is cleared.
- When DSH has no taskbar button (for example, it is hidden in the system tray), it does not flash, but it still sends a Windows notification as long as DSH is not in the foreground.
- Reminders never switch windows, steal focus, or answer on your behalf.

## How it works

- The host plugin observes the `user-questions/request`, `approval/request`, `agent/request-finish`, `agent/error`, and `api-session/error` events read-only. It neither consumes these events nor changes their results.
- Native calls are handled by the bundled `notify.ps1`. Each reminder starts a windowless Windows PowerShell 5.1 helper process; the reminder content is passed through standard input, so no console window flashes on screen.
- The helper uses Win32 taskbar interfaces and Windows Runtime notification APIs for flashing, the badge, and the notification. When taskbar flashing is needed, it stays running until one of the stop conditions above is met or it receives a stop signal from the plugin, then cleans up and exits.
- Notifications use the `dshDesktopAppId` registered by the DSH desktop installation. The plugin reads it from the installation manifest (currently `com.deepseek.dsh`) and falls back to that value when the manifest cannot be found, so notifications appear to come from DSH.

## Privacy and permissions

- The plugin reads only the local information needed for reminders: question, permission-request, and error content from events, plus the app identity from the desktop installation manifest. This text is used only to build notifications on this computer and is not sent anywhere else.
- The plugin makes no network requests, does not store configuration, credentials, or session content, and does not write to DSH sessions.
- The plugin does not modify DSH permissions, approval policies, or task outcomes, and it never automatically chooses options, submits answers, approves requests, or retries requests.
- The plugin uses a one-time stop-signal file in the system temporary directory to end taskbar flashing and removes it when the helper exits.

## Limitations

- Only the Windows 10/11 desktop app is supported; the plugin does not activate on other platforms.
- Windows may not display notifications when notifications for Windows or DSH are disabled, Focus Assist / Do Not Disturb is on, the screen is locked, or the system notification service is unavailable.
- Windows notifications rely on the app identity registered during desktop installation; notifications may not appear for non-desktop installations that lack that identity.
- Taskbar flashing requires DSH to have a visible taskbar button; there is no flashing while it is hidden in the system tray.
- Built-in notification titles, reminder types, field labels, and default messages are currently in Chinese. Multilingual display text in questions and permission requests prefers Chinese, then English, then the first available text.

## Troubleshooting

If you do not see a reminder after enabling the plugin, check the following in order:

1. Confirm that DSH is running as the Windows 10/11 desktop app and that the plugin is enabled.
2. Confirm that DSH is actually not in the foreground. The plugin stays silent while DSH is in the foreground.
3. Check that Windows allows DSH to send notifications, that Focus Assist / Do Not Disturb is off, and that the system notification service is working.
4. If you receive a notification but see no flashing, check whether DSH has a visible taskbar button. When it is hidden in the tray, only notifications are sent.
5. If automatic retries do not produce new notifications, that is expected during the 60-second cooldown.
6. If notifications still do not appear, look for `dsh-unfocused-alert` warnings in the DSH logs; failures to start the helper are recorded there.

## Disabling and uninstalling

Disable or uninstall the plugin on DSH's Plugins page to stop reminders. When you disable or uninstall it, any running helper receives a stop signal, stops flashing, and clears the red badge. The helper also exits on its own when DSH exits. The plugin stores no configuration, credentials, or session content, so no additional cleanup is needed.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
