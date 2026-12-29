using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Snipdew
{
    internal sealed partial class Window : Form
    {
        private const string Host = "snipdew.example";
        private const string Origin = "https://" + Host;
        private const string AppPath = "/" + Assets.Prefix + "/";
        private const string Home = Origin + AppPath + "index.html";

        private readonly string data;
        private readonly Func<string, string> pickFile;
        private Func<string, bool> confirmClose;
        private bool checkingClose, closeApproved;
        private readonly Image splash;
        private readonly Button retry = new Button();
        private readonly Timer watchdog = new Timer();
        private WebView2 browser;
        private string status = "";
        private bool loaderSet;
        private int attempt;
        private int dpi = 96;
        private FormWindowState lastState = FormWindowState.Normal;

        [DllImport("user32.dll")]
        private static extern int GetDpiForWindow(IntPtr handle);
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr handle, int id, ref int value, int bytes);
        [StructLayout(LayoutKind.Sequential)]
        private struct NativeRect
        {
            internal int Left, Top, Right, Bottom;
        }

        internal Window(string folder, Func<string, string> selectFile = null)
        {
            data = folder;
            pickFile = selectFile ?? SaveDialog;
            confirmClose = ConfirmClose;
            Text = Program.Title;
            StartPosition = FormStartPosition.Manual;
            AutoScaleMode = AutoScaleMode.None;
            Location = Screen.FromPoint(Cursor.Position).WorkingArea.Location;
            DoubleBuffered = true;
            ResizeRedraw = true;
            bool dark = !SystemInformation.HighContrast &&
                Object.Equals(Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
                    "AppsUseLightTheme", 1), 0);
            BackColor = SystemInformation.HighContrast ? SystemColors.Window :
                (dark ? Color.FromArgb(16, 18, 26) : Color.FromArgb(250, 251, 255));
            ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText :
                (dark ? Color.FromArgb(226, 227, 242) : Color.FromArgb(58, 64, 84));
            Font = new Font("Segoe UI", 10);
            using (Stream file = Program.Resource("Snipdew.Icon"))
            using (Icon icon = new Icon(file, 48, 48)) Icon = (Icon)icon.Clone();
            using (Stream file = Program.Resource("Snipdew.Splash"))
            using (Image image = Image.FromStream(file)) splash = new Bitmap(image);
            retry.Text = SelectText("重新加载", "Try again");
            retry.FlatStyle = FlatStyle.System;
            retry.Visible = false;
            retry.Click += delegate { LoadPage(); };
            Controls.Add(retry);
            watchdog.Tick += delegate
            {
                if (watchdog.Interval == 12000)
                {
                    status = SelectText("首次启动可能需要一点时间…", "The first launch can take a moment…");
                    watchdog.Interval = 33000;
                }
                else
                {
                    watchdog.Stop();
                    status = SelectText("仍在启动。可以继续等待，或重新加载。", "Still starting. Keep waiting or try again.");
                    retry.Visible = true;
                }
                Invalidate();
            };
        }

        private static string SelectText(string zh, string en)
        {
            return Program.Chinese ? zh : en;
        }

        private int Units(int value) { return (int)Math.Round(value * dpi / 96.0); }

        protected override void OnHandleCreated(EventArgs args)
        {
            base.OnHandleCreated(args);
            dpi = GetDpiForWindow(Handle);
            if (dpi < 96) dpi = 96;
            Rectangle area = Screen.FromHandle(Handle).WorkingArea;
            int width = Math.Min(Units(1180), (int)(area.Width * 0.92));
            int height = Math.Min(Units(840), (int)(area.Height * 0.94));
            MinimumSize = new Size(Math.Min(Units(440), width), Math.Min(Units(480), height));
            Bounds = new Rectangle(area.X + (area.Width - width) / 2, area.Y + (area.Height - height) / 2, width, height);
            if (!SystemInformation.HighContrast)
            {
                int dark = BackColor.GetBrightness() < .5 ? 1 : 0;
                DwmSetWindowAttribute(Handle, 20, ref dark, 4);
            }
        }

        protected override void WndProc(ref Message message)
        {
            if (message.Msg == 0x02E0) // WM_DPICHANGED
            {
                dpi = (int)(message.WParam.ToInt64() & 0xffff);
                NativeRect rect = (NativeRect)Marshal.PtrToStructure(message.LParam, typeof(NativeRect));
                Rectangle proposed = Rectangle.FromLTRB(rect.Left, rect.Top, rect.Right, rect.Bottom);
                Rectangle work = Screen.FromRectangle(proposed).WorkingArea;
                MinimumSize = new Size(Math.Min(Units(440), work.Width), Math.Min(Units(480), work.Height));
                Bounds = proposed;
                message.Result = IntPtr.Zero;
                return;
            }
            base.WndProc(ref message);
        }

        protected override void OnResize(EventArgs args)
        {
            base.OnResize(args);
            if (WindowState != FormWindowState.Minimized) lastState = WindowState;
            retry.SetBounds((ClientSize.Width - Units(136)) / 2, ClientSize.Height / 2 + Units(70), Units(136), Units(38));
        }

        protected override void OnPaint(PaintEventArgs args)
        {
            base.OnPaint(args);
            if (browser != null && browser.Visible) return;
            int cx = ClientSize.Width / 2, cy = ClientSize.Height / 2;
            int size = Units(76);
            args.Graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
            args.Graphics.DrawImage(splash, cx - size / 2, cy - size / 2 - (status.Length > 0 ? Units(50) : 0), size, size);
            if (status.Length > 0)
            {
                int width = Math.Min(Units(520), ClientSize.Width - Units(40));
                TextRenderer.DrawText(args.Graphics, status, Font, new Rectangle(cx - width / 2, cy, width, Units(66)), ForeColor,
                    TextFormatFlags.HorizontalCenter | TextFormatFlags.WordBreak | TextFormatFlags.NoPrefix);
            }
        }

        internal void BringBack()
        {
            if (IsDisposed || Disposing) return;
            if (WindowState == FormWindowState.Minimized) WindowState = lastState;
            Activate();
            if (browser != null && browser.Visible) browser.Focus();
        }

        protected override void OnShown(EventArgs args)
        {
            base.OnShown(args);
            LoadPage();
        }

        protected override void OnFormClosing(FormClosingEventArgs args)
        {
            // Ask the page once per user request. Never hold up logoff or shutdown.
            if (args.CloseReason == CloseReason.UserClosing && !closeApproved && browser != null && !browser.IsDisposed)
            {
                args.Cancel = true;
                if (!checkingClose)
                {
                    checkingClose = true;
                    int id = attempt;
                    BeginInvoke(new Action(delegate { CheckClose(id); }));
                }
            }
            base.OnFormClosing(args);
        }

        private bool ConfirmClose(string message)
        {
            return MessageBox.Show(this, message, Program.Title, MessageBoxButtons.OKCancel,
                MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) == DialogResult.OK;
        }

        private async Task<string> ClosePrompt()
        {
            try
            {
                CoreWebView2 core = browser.CoreWebView2;
                if (core == null || !IsHome(core.Source)) return "";
                // Request only the localized warning. URI encoding keeps it ASCII inside WebView2's JSON result.
                string reply = await core.ExecuteScriptAsync(
                    "(()=>{const ask=window.snipdewCloseGuard;if(typeof ask!=='function')return '';" +
                    "const text=ask();return typeof text==='string'&&text.length<1024?encodeURIComponent(text):null})()");
                if (reply != null && reply.Length >= 2 && reply[0] == '"' && reply[reply.Length - 1] == '"')
                    return Uri.UnescapeDataString(reply.Substring(1, reply.Length - 2)).Trim();
            }
            catch (Exception) { /* A failed renderer can no longer report the current editing state. */ }
            return null;
        }

        private static async Task<string> WaitForPrompt(Task<string> query, int timeout)
        {
            string text = await Task.WhenAny(query, Task.Delay(timeout)) == query ? await query : null;
            return text ?? SelectText("暂时无法确认词单是否已保存。仍要退出吗？",
                "Snipdew could not check whether your list was saved. Exit anyway?");
        }

        private async void CheckClose(int id)
        {
            try
            {
                if (!Current(id)) return;
                string message = await WaitForPrompt(ClosePrompt(), 1500);
                if (!Current(id) || (message.Length > 0 && !confirmClose(message))) return;
                if (!Current(id)) return;
                closeApproved = true;
                Close();
            }
            finally
            {
                closeApproved = checkingClose = false;
            }
        }

        private bool Current(int id) { return !IsDisposed && !Disposing && id == attempt; }

        private async void LoadPage()
        {
            int id = ++attempt;
            if (browser != null) { browser.Dispose(); browser = null; }
            retry.Hide();
            status = "";
            Invalidate();
            watchdog.Interval = 12000;
            watchdog.Start();
            try
            {
                Assets assets = new Assets(data);
                await Task.Run(new Action(assets.Prepare));
                if (!Current(id)) return;
                if (!loaderSet)
                {
                    CoreWebView2Environment.SetLoaderDllFolderPath(assets.DirectoryPath);
                    loaderSet = true;
                }
                CoreWebView2EnvironmentOptions options = new CoreWebView2EnvironmentOptions
                {
                    IsCustomCrashReportingEnabled = true,
                    AllowSingleSignOnUsingOSPrimaryAccount = false,
                    ScrollBarStyle = SystemInformation.HighContrast
                        ? CoreWebView2ScrollbarStyle.Default : CoreWebView2ScrollbarStyle.FluentOverlay
                };
                CoreWebView2Environment environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "Profile"), options);
                if (!Current(id)) return;
                browser = new WebView2 { Visible = false, Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
                Controls.Add(browser);
                await browser.EnsureCoreWebView2Async(environment);
                if (!Current(id)) return;
                browser.AllowExternalDrop = true;
                CoreWebView2 core = browser.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping(Host, assets.WebRoot, CoreWebView2HostResourceAccessKind.Deny);
                ApplyPolicy(core, environment);
                bool ready = false;
                core.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs result)
                {
                    if (!Current(id) || ready) return;
                    if (result.IsSuccess && IsHome(core.Source))
                    {
                        ready = true;
                        watchdog.Stop();
                        retry.Hide();
                        browser.Show();
                        browser.Focus();
                    }
                    else if (result.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled)
                        Fail(id, SelectText("未能加载本地页面，请重试。", "Could not open the local page. Please try again."));
                };
                core.ProcessFailed += delegate(object sender, CoreWebView2ProcessFailedEventArgs failure)
                {
                    if (failure.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        failure.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited)
                        Fail(id, SelectText("页面意外关闭，请重新加载。", "The page closed unexpectedly. Please reload it."));
                };
                core.Navigate(Home);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                Fail(id, SelectText("请安装 Microsoft Edge WebView2 运行时后重试。",
                    "Install the Microsoft Edge WebView2 Runtime, then try again."));
            }
            catch (UnauthorizedAccessException)
            {
                Fail(id, SelectText("无法写入本地应用文件夹，请检查文件夹权限。",
                    "Snipdew cannot write to its local app folder. Check the folder permissions."));
            }
            catch (IOException)
            {
                Fail(id, SelectText("无法准备本地文件，请检查磁盘空间和文件夹权限。",
                    "Snipdew could not prepare its files. Check available space and folder permissions."));
            }
            catch (Exception ex)
            {
                Fail(id, SelectText("无法启动拾词，请检查存储空间和 WebView2 运行时。",
                    "Check available storage and the WebView2 Runtime, then try again.") + "\n" + ex.GetType().Name);
            }
        }

        private void Fail(int id, string reason)
        {
            if (!Current(id)) return;
            ++attempt;
            watchdog.Stop();
            if (browser != null) browser.Hide();
            status = reason;
            retry.Show();
            Invalidate();
        }

        protected override void Dispose(bool disposing)
        {
            ++attempt;
            if (disposing)
            {
                watchdog.Dispose();
                splash.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
