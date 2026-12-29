// Compiled only by build.ps1 -Verify, in a separate process with its own temporary profile.
using Microsoft.Web.WebView2.Core;
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.CompilerServices;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Snipdew
{
    internal static class Smoke
    {
        [STAThread]
        private static int Main()
        {
            try
            {
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
                AppDomain.CurrentDomain.AssemblyResolve += Program.ResolveSdk;
                return Run();
            }
            catch (Exception ex)
            {
                File.WriteAllText("verify.log", ex.ToString());
                return 1;
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static int Run()
        {
            string folder = Path.Combine(Environment.CurrentDirectory, "test-data");
            Directory.CreateDirectory(folder);
            int result = 1;
            Process testBrowser = null;
            using (Window window = new Window(folder, name => Path.Combine(folder, Path.GetFileName(name))))
            {
                window.ShowInTaskbar = false;
                window.Opacity = 0;
                IntPtr handle = window.Handle;
                window.BeginInvoke(new Action(async delegate
                {
                    try
                    {
                        await window.VerifyAsync();
                        result = 0;
                    }
                    catch (Exception ex) { File.WriteAllText("verify.log", ex.ToString()); }
                    finally
                    {
                        testBrowser = window.TestBrowser();
                        Application.ExitThread();
                    }
                }));
                Application.Run();
            }
            // WebView2 releases the profile lock asynchronously after the last control closes.
            if (testBrowser != null)
                using (testBrowser) testBrowser.WaitForExit(15000);
            return result;
        }
    }

    internal sealed partial class Window
    {
        internal Process TestBrowser()
        {
            try
            {
                if (browser != null && browser.CoreWebView2 != null)
                    return Process.GetProcessById((int)browser.CoreWebView2.BrowserProcessId);
            }
            catch (ArgumentException) { /* The test browser has already exited. */ }
            catch (InvalidOperationException) { /* The control was already closed. */ }
            return null;
        }

        internal async Task VerifyAsync()
        {
            Stopwatch clock = Stopwatch.StartNew();
            if (!IsHome(Home) || IsOrigin("https://snipdew.example.invalid/") ||
                IsResource("https://unrelated.invalid/script.js") || IsResource("file:///C:/test.txt") ||
                !IsRepository(Repository + "/releases") || IsRepository(Repository + "?extra") ||
                IsRepository(Repository + "/other") || ExportTypes.Contains(".exe"))
                throw new InvalidOperationException("Unexpected URL or export policy.");

            // Deliberately damage our own disposable copy. Startup must restore it.
            Assets assets = new Assets(data);
            await Task.Run(new Action(assets.Prepare));
            string index = Path.Combine(assets.WebRoot, Assets.Prefix, "index.html");
            string expected = File.ReadAllText(index);
            File.WriteAllText(index, "Test of interrupted extraction");
            LoadPage();
            CoreWebView2 core;
            while (true)
            {
                if (attempt > 1 || clock.ElapsedMilliseconds > 45000)
                    throw new InvalidOperationException("Startup failed. " + status);
                core = browser == null ? null : browser.CoreWebView2;
                if (core != null && IsHome(core.Source) && await core.ExecuteScriptAsync("document.readyState === 'complete'") == "true")
                    break;
                await Task.Delay(75);
            }
            if (!browser.AllowExternalDrop || core.Settings.AreHostObjectsAllowed || core.Settings.IsWebMessageEnabled ||
                File.ReadAllText(index) != expected) throw new InvalidOperationException("Host setup failed.");

            await VerifyClosing(core);
            await core.ExecuteScriptAsync(SyntheticPage);
            string file = Path.Combine(data, "Snipdew-test.txt");
            while (clock.ElapsedMilliseconds < 90000)
            {
                string state = await core.ExecuteScriptAsync("window.snipdewSmoke");
                if (state != "null" && state != "\"ok\"") throw new InvalidOperationException("Page test failed. " + state);
                if (state == "\"ok\"" && File.Exists(file))
                {
                    string text = File.ReadAllText(file);
                    if (text != "今日5词：\n\n1. garden\n2. sunset\n3. take on\n4. forest\n5. market")
                        throw new InvalidDataException("Unexpected exported text. " + text);
                    File.WriteAllText("verify.log", "Verified WebView2 " + core.Environment.BrowserVersionString +
                        ", close protection, mobile QR, offline OCR, text export, URL policy and local repair in " + clock.ElapsedMilliseconds + " ms.");
                    return;
                }
                await Task.Delay(100);
            }
            throw new TimeoutException("The OCR or export test did not finish.");
        }

        private async Task VerifyClosing(CoreWebView2 core)
        {
            if (await ClosePrompt() != "") throw new InvalidOperationException("Unexpected home screen prompt.");
            TaskCompletionSource<string> stalled = new TaskCompletionSource<string>();
            if (String.IsNullOrEmpty(await WaitForPrompt(stalled.Task, 25)))
                throw new InvalidOperationException("A stalled page must offer a choice.");
            FormClosingEventArgs shutdown = new FormClosingEventArgs(CloseReason.WindowsShutDown, false);
            OnFormClosing(shutdown);
            if (shutdown.Cancel || checkingClose) throw new InvalidOperationException("Shutdown was blocked.");

            int prompts = 0, approvals = 0;
            bool agree = false;
            string last = null;
            confirmClose = delegate(string message) { ++prompts; last = message; return agree; };
            FormClosingEventHandler observe = delegate(object sender, FormClosingEventArgs args)
            {
                // Stop after the approved close so the same hidden window can finish the other checks.
                if (closeApproved) { ++approvals; args.Cancel = true; }
            };
            FormClosing += observe;
            try
            {
                await core.ExecuteScriptAsync("window.testOriginalGuard=window.snipdewCloseGuard;" +
                    "window.snipdewCloseGuard=()=> '识别中 50%\\nExit?';");
                Close();
                Close();
                await WaitForCloseCheck();
                if (prompts != 1 || approvals != 0 || last != "识别中 50%\nExit?")
                    throw new InvalidOperationException("Repeated close or cancellation failed.");
                agree = true;
                Close();
                await WaitForCloseCheck();
                if (prompts != 2 || approvals != 1) throw new InvalidOperationException("Confirmation failed.");
                agree = false;
                await core.ExecuteScriptAsync("window.snipdewCloseGuard=()=>{throw Error('test')};");
                Close();
                await WaitForCloseCheck();
                if (prompts != 3 || approvals != 1 || String.IsNullOrEmpty(last))
                    throw new InvalidOperationException("Missing fallback warning.");
                await core.ExecuteScriptAsync("window.snipdewCloseGuard=()=>'';");
                Close();
                await WaitForCloseCheck();
                if (prompts != 3 || approvals != 2) throw new InvalidOperationException("Clean close failed.");
            }
            finally
            {
                FormClosing -= observe;
            }
            await core.ExecuteScriptAsync("window.snipdewCloseGuard=window.testOriginalGuard;delete window.testOriginalGuard;");
        }

        private async Task WaitForCloseCheck()
        {
            Stopwatch timer = Stopwatch.StartNew();
            while (checkingClose && timer.ElapsedMilliseconds < 4000) await Task.Delay(20);
            if (checkingClose || IsDisposed) throw new InvalidOperationException("Unexpected close state.");
        }

        private const string SyntheticPage = @"
        (async () => {
          try {
            if (!isSecureContext || typeof navigator.clipboard?.writeText !== 'function' ||
                !document.querySelector('input[type=file][multiple]')) throw new Error('Missing page capabilities');
            const phone = document.querySelector('#install');
            if (!document.documentElement.dataset.mode || !document.querySelector('#choose svg') ||
                !phone || phone.hidden || phone.dataset.t !== 'phoneLink' || !phone.getAttribute('aria-label'))
              throw new Error('The desktop interface did not finish initialization');
            phone.click();
            const qr = document.querySelector('#sheet[open] img.qr');
            if (!qr || new URL(qr.src).origin !== location.origin) throw new Error('Missing local phone QR');
            await qr.decode();
            if (!qr.naturalWidth || qr.naturalWidth !== qr.naturalHeight) throw new Error('Invalid phone QR');
            document.querySelector('#sheet [data-do=close]').click();
            const { recognize, dispose } = await import('./ocr/index.js');
            const canvas = document.createElement('canvas');
            canvas.width = 2000;
            canvas.height = 1400;
            const g = canvas.getContext('2d');
            g.fillStyle = '#444851';
            g.fillRect(0, 0, 2000, 1400);
            g.fillStyle = '#edf1f5';
            g.font = 'bold 36px Arial';
            ['garden','sunset','take on','forest','market'].forEach((word, i) => g.fillText(word, 120, 180 + i * 100));
            const sample = await new Promise(resolve => canvas.toBlob(resolve));
            const {rows} = await recognize(sample);
            dispose();
            const text = '今日' + rows.length + '词：\n\n' + rows.map((r, i) => (i + 1) + '. ' + r.text).join('\n');
            const link = document.createElement('a');
            link.download = 'Snipdew-test.txt';
            link.href = URL.createObjectURL(new Blob([text], {type: 'text/plain;charset=utf-8'}));
            document.body.append(link);
            link.click();
            link.remove();
            window.snipdewSmoke = 'ok';
          } catch (err) {
            window.snipdewSmoke = String(err);
          }
        })();";
    }
}
