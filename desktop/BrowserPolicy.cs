using Microsoft.Web.WebView2.Core;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace Snipdew
{
    internal sealed partial class Window
    {
        private const string Repository = "https://github.com/IceDuD/snipdew";
        private static readonly HashSet<string> MenuCommands = new HashSet<string> {
            "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "delete", "selectAll", "copyImage"
        };
        private static readonly HashSet<string> ExportTypes = new HashSet<string>(StringComparer.OrdinalIgnoreCase) {
            ".txt", ".csv", ".json"
        };

        private static bool IsOrigin(string url)
        {
            Uri uri;
            return Uri.TryCreate(url, UriKind.Absolute, out uri) && uri.Scheme == Uri.UriSchemeHttps &&
                uri.Host == Host && uri.IsDefaultPort && uri.UserInfo.Length == 0;
        }

        private static bool IsHome(string url)
        {
            return IsOrigin(url) && new Uri(url).AbsolutePath == AppPath + "index.html";
        }

        private static bool IsBlob(string url)
        {
            return url != null && url.StartsWith("blob:" + Origin + "/", StringComparison.Ordinal);
        }

        private static bool IsResource(string url)
        {
            if (String.IsNullOrEmpty(url)) return false;
            return IsBlob(url) || url.StartsWith("data:", StringComparison.Ordinal) ||
                (IsOrigin(url) && new Uri(url).AbsolutePath.StartsWith(AppPath, StringComparison.Ordinal));
        }

        private static bool IsRepository(string url)
        {
            return url == Repository || url == Repository + "/" ||
                url == Repository + "/releases" || url == Repository + "/releases/";
        }

        private void OpenLink(CoreWebView2 core, string url, bool userInitiated)
        {
            if (!userInitiated || !IsHome(core.Source) || !IsRepository(url)) return;
            BeginInvoke(new Action(delegate
            {
                try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
                catch (Exception)
                {
                    MessageBox.Show(this, SelectText("无法打开默认浏览器。", "Could not open your browser."), Program.Title);
                }
            }));
        }

        private void ApplyPolicy(CoreWebView2 core, CoreWebView2Environment environment)
        {
            core.Settings.AreHostObjectsAllowed = false;
            core.Settings.IsWebMessageEnabled = false;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.AreBrowserAcceleratorKeysEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsBuiltInErrorPageEnabled = false;
            core.Profile.IsGeneralAutofillEnabled = false;
            core.Profile.IsPasswordAutosaveEnabled = false;

            core.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
            {
                if (IsHome(e.Uri)) return;
                e.Cancel = true;
                OpenLink(core, e.Uri, e.IsUserInitiated && !e.IsRedirected);
            };
            core.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
            {
                e.Handled = true;
                OpenLink(core, e.Uri, e.IsUserInitiated);
            };
            core.FrameNavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e) { e.Cancel = true; };
            core.LaunchingExternalUriScheme += delegate(object sender, CoreWebView2LaunchingExternalUriSchemeEventArgs e) { e.Cancel = true; };
            core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All, CoreWebView2WebResourceRequestSourceKinds.All);
            core.WebResourceRequested += delegate(object sender, CoreWebView2WebResourceRequestedEventArgs e)
            {
                if (!IsResource(e.Request.Uri))
                    e.Response = environment.CreateWebResourceResponse(null, 403, "Forbidden", "Cache-Control: no-store");
            };
            core.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e)
            {
                e.SavesInProfile = false;
                bool paste = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && e.IsUserInitiated &&
                    IsOrigin(e.Uri) && IsHome(core.Source);
                e.State = paste ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny;
            };
            core.ContextMenuRequested += delegate(object sender, CoreWebView2ContextMenuRequestedEventArgs e)
            {
                for (int i = e.MenuItems.Count - 1; i >= 0; --i)
                    if (!MenuCommands.Contains(e.MenuItems[i].Name)) e.MenuItems.RemoveAt(i);
                if (e.MenuItems.Count == 0) e.Handled = true;
            };
            core.DownloadStarting += Export;
        }

        private string SaveDialog(string name)
        {
            string extension = Path.GetExtension(name);
            using (SaveFileDialog dialog = new SaveFileDialog())
            {
                dialog.Title = SelectText("保存词单", "Save word list");
                dialog.FileName = name;
                dialog.Filter = extension.TrimStart('.').ToUpperInvariant() + " (*" + extension + ")|*" + extension;
                dialog.DefaultExt = extension.TrimStart('.');
                dialog.AddExtension = true;
                dialog.OverwritePrompt = true;
                dialog.RestoreDirectory = true;
                dialog.FileOk += delegate(object sender, System.ComponentModel.CancelEventArgs e)
                {
                    if (String.Equals(Path.GetExtension(dialog.FileName), extension, StringComparison.OrdinalIgnoreCase)) return;
                    e.Cancel = true;
                    MessageBox.Show(this, SelectText("请使用此文件扩展名 ", "Use this file extension ") + extension, Program.Title);
                };
                return dialog.ShowDialog(this) == DialogResult.OK ? dialog.FileName : null;
            }
        }

        private void Export(object sender, CoreWebView2DownloadStartingEventArgs e)
        {
            e.Handled = true;
            CoreWebView2DownloadOperation download = e.DownloadOperation;
            string name = Path.GetFileName(e.ResultFilePath);
            if (!IsHome(((CoreWebView2)sender).Source) || !IsBlob(download.Uri) || !ExportTypes.Contains(Path.GetExtension(name)))
            {
                e.Cancel = true;
                return;
            }
            // Show the modal picker outside the WebView callback to avoid a nested COM message loop.
            CoreWebView2Deferral deferral = e.GetDeferral();
            BeginInvoke(new Action(delegate
            {
                try
                {
                    string target = pickFile(name);
                    if (String.IsNullOrEmpty(target) || !Path.IsPathRooted(target) ||
                        !String.Equals(Path.GetExtension(name), Path.GetExtension(target), StringComparison.OrdinalIgnoreCase))
                    {
                        e.Cancel = true;
                        return;
                    }
                    e.ResultFilePath = target;
                    download.StateChanged += CheckExport;
                }
                catch (Exception)
                {
                    e.Cancel = true;
                    SaveError();
                }
                finally { deferral.Complete(); }
            }));
        }

        private void CheckExport(object sender, object args)
        {
            CoreWebView2DownloadOperation download = (CoreWebView2DownloadOperation)sender;
            if (download.State == CoreWebView2DownloadState.InProgress) return;
            download.StateChanged -= CheckExport;
            if (!Disposing && !IsDisposed && download.State == CoreWebView2DownloadState.Interrupted &&
                download.InterruptReason != CoreWebView2DownloadInterruptReason.UserCanceled &&
                download.InterruptReason != CoreWebView2DownloadInterruptReason.UserShutdown)
                BeginInvoke(new Action(SaveError));
        }

        private void SaveError()
        {
            MessageBox.Show(this, SelectText("未能保存文件，请更换保存位置后重试。",
                "Could not save the file. Choose a different folder and try again."),
                Program.Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }
}
