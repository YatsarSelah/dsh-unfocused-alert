param(
  [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'

try {
  Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

[ComImport]
[Guid("ea1afb91-9e28-4b86-90e9-9e9f8a5eefaf")]
[InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface ITaskbarList3
{
    void HrInit();
    void AddTab(IntPtr hwnd);
    void DeleteTab(IntPtr hwnd);
    void ActivateTab(IntPtr hwnd);
    void SetActiveAlt(IntPtr hwnd);
    void MarkFullscreenWindow(IntPtr hwnd, [MarshalAs(UnmanagedType.Bool)] bool fFullscreen);
    void SetProgressValue(IntPtr hwnd, ulong ullCompleted, ulong ullTotal);
    void SetProgressState(IntPtr hwnd, int tbpFlags);
    void RegisterTab(IntPtr hwndTab, IntPtr hwndMDI);
    void UnregisterTab(IntPtr hwndTab);
    void SetTabOrder(IntPtr hwndTab, IntPtr hwndInsertBefore);
    void SetTabActive(IntPtr hwndTab, IntPtr hwndMDI, uint dwReserved);
    void ThumbBarAddButtons(IntPtr hwnd, uint cButtons, IntPtr pButton);
    void ThumbBarUpdateButtons(IntPtr hwnd, uint cButtons, IntPtr pButton);
    void ThumbBarSetImageList(IntPtr hwnd, IntPtr himl);
    void SetOverlayIcon(IntPtr hwnd, IntPtr hIcon, [MarshalAs(UnmanagedType.LPWStr)] string pszDescription);
    void SetThumbnailTooltip(IntPtr hwnd, [MarshalAs(UnmanagedType.LPWStr)] string pszTip);
    void SetThumbnailClip(IntPtr hwnd, IntPtr prcClip);
}

[ComImport]
[Guid("56FDF344-FD6D-11D0-958A-006097C9A090")]
public class TaskbarList
{
}

public static class AttentionNative
{
    private const uint PROCESS_QUERY_LIMITED_INFORMATION = 0x1000;
    private const int GWL_EXSTYLE = -20;
    private const uint GW_OWNER = 4;
    private const long WS_EX_TOOLWINDOW = 0x80;
    private const long WS_EX_APPWINDOW = 0x40000;
    private const uint FLASHW_STOP = 0;
    private const uint FLASHW_TRAY = 2;
    private const uint FLASHW_TIMERNOFG = 12;

    private delegate bool EnumWindowsProc(IntPtr hwnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct FLASHWINFO
    {
        public uint cbSize;
        public IntPtr hwnd;
        public uint dwFlags;
        public uint uCount;
        public uint dwTimeout;
    }

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc callback, IntPtr lParam);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hwnd, out uint processId);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hwnd);

    [DllImport("user32.dll")]
    private static extern IntPtr GetForegroundWindow();

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr hwnd, uint command);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongPtrW")]
    private static extern IntPtr GetWindowLongPtr(IntPtr hwnd, int index);

    [DllImport("user32.dll", EntryPoint = "FlashWindowEx")]
    private static extern bool FlashWindowEx(ref FLASHWINFO info);

    [DllImport("user32.dll", EntryPoint = "DestroyIcon")]
    private static extern bool DestroyIcon(IntPtr icon);

    [DllImport("kernel32.dll", SetLastError = true)]
    private static extern IntPtr OpenProcess(uint access, bool inheritHandle, uint processId);

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);

    [DllImport("kernel32.dll")]
    private static extern bool CloseHandle(IntPtr handle);

    private static readonly List<IntPtr> activeWindows = new List<IntPtr>();
    private static ITaskbarList3 taskbar;
    private static IntPtr redIcon = IntPtr.Zero;

    public static bool IsDshFocused(string dshExecutable)
    {
        IntPtr foreground = GetForegroundWindow();
        if (foreground == IntPtr.Zero) return false;
        string image = ImageOfWindow(foreground);
        return SameExecutable(image, dshExecutable);
    }

    public static bool IsProcessAlive(int processId)
    {
        try
        {
            using (Process process = Process.GetProcessById(processId))
            {
                return !process.HasExited;
            }
        }
        catch
        {
            return false;
        }
    }

    public static bool HasTaskbarWindow(string dshExecutable)
    {
        return FindTaskbarWindows(dshExecutable).Count > 0;
    }

    public static bool StartAttention(string dshExecutable)
    {
        StopAttention();
        List<IntPtr> windows = FindTaskbarWindows(dshExecutable);
        if (windows.Count == 0) return false;
        activeWindows.AddRange(windows);

        try
        {
            ITaskbarList3 list = (ITaskbarList3)new TaskbarList();
            list.HrInit();
            taskbar = list;
            redIcon = CreateAlertIcon();
            if (redIcon != IntPtr.Zero)
            {
                foreach (IntPtr hwnd in activeWindows)
                {
                    try { taskbar.SetOverlayIcon(hwnd, redIcon, "DSH 需要你处理"); }
                    catch { }
                }
            }
        }
        catch
        {
            taskbar = null;
        }

        foreach (IntPtr hwnd in activeWindows)
        {
            Flash(hwnd, FLASHW_TRAY | FLASHW_TIMERNOFG);
        }
        return true;
    }

    public static void StopAttention()
    {
        foreach (IntPtr hwnd in activeWindows)
        {
            try { Flash(hwnd, FLASHW_STOP); }
            catch { }
            if (taskbar != null)
            {
                try { taskbar.SetOverlayIcon(hwnd, IntPtr.Zero, null); }
                catch { }
            }
        }
        activeWindows.Clear();
        if (redIcon != IntPtr.Zero)
        {
            try { DestroyIcon(redIcon); }
            catch { }
            redIcon = IntPtr.Zero;
        }
        taskbar = null;
    }

    private static List<IntPtr> FindTaskbarWindows(string dshExecutable)
    {
        List<IntPtr> result = new List<IntPtr>();
        EnumWindows(delegate(IntPtr hwnd, IntPtr lParam)
        {
            if (!IsWindowVisible(hwnd)) return true;
            long extendedStyle = GetWindowLongPtr(hwnd, GWL_EXSTYLE).ToInt64();
            bool appWindow = (extendedStyle & WS_EX_APPWINDOW) != 0;
            if ((extendedStyle & WS_EX_TOOLWINDOW) != 0 && !appWindow) return true;
            if (GetWindow(hwnd, GW_OWNER) != IntPtr.Zero && !appWindow) return true;
            if (SameExecutable(ImageOfWindow(hwnd), dshExecutable)) result.Add(hwnd);
            return true;
        }, IntPtr.Zero);
        return result;
    }

    private static string ImageOfWindow(IntPtr hwnd)
    {
        uint processId;
        GetWindowThreadProcessId(hwnd, out processId);
        if (processId == 0) return null;
        IntPtr process = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, processId);
        if (process == IntPtr.Zero) return null;
        try
        {
            StringBuilder image = new StringBuilder(2048);
            uint length = (uint)image.Capacity;
            return QueryFullProcessImageName(process, 0, image, ref length) ? image.ToString() : null;
        }
        finally
        {
            CloseHandle(process);
        }
    }

    private static bool SameExecutable(string image, string expected)
    {
        if (String.IsNullOrEmpty(image) || String.IsNullOrEmpty(expected)) return false;
        try
        {
            return String.Equals(
                System.IO.Path.GetFullPath(image),
                System.IO.Path.GetFullPath(expected),
                StringComparison.OrdinalIgnoreCase);
        }
        catch
        {
            return String.Equals(image, expected, StringComparison.OrdinalIgnoreCase);
        }
    }

    private static void Flash(IntPtr hwnd, uint flags)
    {
        FLASHWINFO info = new FLASHWINFO();
        info.cbSize = (uint)Marshal.SizeOf(typeof(FLASHWINFO));
        info.hwnd = hwnd;
        info.dwFlags = flags;
        info.uCount = 0;
        info.dwTimeout = 0;
        FlashWindowEx(ref info);
    }

    private static IntPtr CreateAlertIcon()
    {
        try
        {
            using (Bitmap bitmap = new Bitmap(32, 32, PixelFormat.Format32bppArgb))
            {
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    graphics.SmoothingMode = SmoothingMode.AntiAlias;
                    graphics.Clear(Color.Transparent);
                    using (SolidBrush red = new SolidBrush(Color.FromArgb(255, 217, 48, 37)))
                    {
                        graphics.FillEllipse(red, 1, 1, 30, 30);
                    }
                    using (Pen white = new Pen(Color.White, 3.6f))
                    {
                        white.StartCap = LineCap.Round;
                        white.EndCap = LineCap.Round;
                        graphics.DrawLine(white, 16f, 8.5f, 16f, 18.5f);
                    }
                    graphics.FillEllipse(Brushes.White, 13.8f, 22.2f, 4.4f, 4.4f);
                }
                return bitmap.GetHicon();
            }
        }
        catch
        {
            return IntPtr.Zero;
        }
    }
}
'@ -ReferencedAssemblies 'System.Drawing'

  if ($ValidateOnly) {
    Write-Output 'OK'
    exit 0
  }
} catch {
  if ($ValidateOnly) {
    [Console]::Error.WriteLine($_.Exception.ToString())
    exit 1
  }
  exit 0
}

if ($ValidateOnly) { exit 0 }

$PayloadBase64 = [Console]::In.ReadToEnd().Trim()
if ([string]::IsNullOrWhiteSpace($PayloadBase64)) { exit 0 }

$stopFile = ''
$attentionStarted = $false

function Remove-StopFile {
  if (-not [string]::IsNullOrWhiteSpace($stopFile)) {
    Remove-Item -LiteralPath $stopFile -Force -ErrorAction SilentlyContinue
  }
}

function Test-StopRequested {
  if ([string]::IsNullOrWhiteSpace($stopFile)) { return $false }
  return Test-Path -LiteralPath $stopFile -PathType Leaf
}

function Show-DshToast {
  param(
    [Parameter(Mandatory = $true)][string]$Title,
    [Parameter(Mandatory = $true)][string]$Body,
    [Parameter(Mandatory = $true)][string]$AppId
  )

  [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null
  [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null

  $safeTitle = [System.Security.SecurityElement]::Escape($Title)
  $safeBody = [System.Security.SecurityElement]::Escape($Body)
  $xmlText = '<toast><visual><binding template="ToastGeneric"><text>' + $safeTitle + '</text><text>' + $safeBody + '</text></binding></visual></toast>'

  $xml = New-Object Windows.Data.Xml.Dom.XmlDocument
  $xml.LoadXml($xmlText)
  $toast = New-Object Windows.UI.Notifications.ToastNotification -ArgumentList $xml
  $toast.Tag = [Guid]::NewGuid().ToString('N').Substring(0, 16)
  $toast.Group = 'dsh-attention'
  $notifier = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($AppId)
  $notifier.Show($toast)
}

try {
  $json = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($PayloadBase64))
  $payload = $json | ConvertFrom-Json
  $stopFile = [string]$payload.stopFile
  if (Test-StopRequested) {
    Remove-StopFile
    exit 0
  }

  $dshExecutable = [string]$payload.dshExe
  $title = [string]$payload.title
  $body = [string]$payload.body
  $appId = [string]$payload.appId
  $showTaskbar = $true
  if ($null -ne $payload.taskbar) { $showTaskbar = [bool]$payload.taskbar }
  $showNotification = $true
  if ($null -ne $payload.windowsNotification) { $showNotification = [bool]$payload.windowsNotification }
  if ([string]::IsNullOrWhiteSpace($appId)) { $appId = 'com.deepseek.dsh' }
  $parentPid = 0
  [void][int]::TryParse([string]$payload.parentPid, [ref]$parentPid)
  $maxLifetimeMinutes = 15
  [void][int]::TryParse([string]$payload.maxLifetimeMinutes, [ref]$maxLifetimeMinutes)
  if ($maxLifetimeMinutes -lt 1) { $maxLifetimeMinutes = 15 }

  if (-not [string]::IsNullOrWhiteSpace($dshExecutable) -and -not [AttentionNative]::IsDshFocused($dshExecutable)) {
    if ($showTaskbar) {
      try {
        $attentionStarted = [AttentionNative]::StartAttention($dshExecutable)
      } catch {
        $attentionStarted = $false
      }
    }

    if ($showNotification -and -not [string]::IsNullOrWhiteSpace($title) -and -not [string]::IsNullOrWhiteSpace($body)) {
      try {
        Show-DshToast -Title $title -Body $body -AppId $appId
      } catch {
      }
    }

    if ($showTaskbar -and $attentionStarted) {
      $deadline = [DateTime]::UtcNow.AddMinutes($maxLifetimeMinutes)
      while ([DateTime]::UtcNow -lt $deadline) {
        Start-Sleep -Milliseconds 350
        if (Test-StopRequested) { break }
        if ($parentPid -gt 0 -and -not [AttentionNative]::IsProcessAlive($parentPid)) { break }
        if ([AttentionNative]::IsDshFocused($dshExecutable)) { break }
        if (-not [AttentionNative]::HasTaskbarWindow($dshExecutable)) { break }
      }
    }
  }
} catch {
  # A reminder must never produce a PowerShell dialog or disturb the task.
} finally {
  try { [AttentionNative]::StopAttention() } catch { }
  Remove-StopFile
}
