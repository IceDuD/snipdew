using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Threading;
using System.Windows.Forms;

[assembly: AssemblyTitle("Snipdew")]
[assembly: AssemblyProduct("Snipdew")]
[assembly: AssemblyDescription("Snipdew · 拾词")]
[assembly: AssemblyCompany("Snipdew contributors")]
[assembly: ComVisible(false)]

namespace Snipdew
{
    internal static class Program
    {
        internal static readonly bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "zh";
        internal static readonly string Title = Chinese ? "Snipdew · 拾词" : "Snipdew";
        private static readonly Dictionary<string, Assembly> Embedded = new Dictionary<string, Assembly>();

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern IntPtr FindWindow(string className, string caption);
        [DllImport("user32.dll")]
        private static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
        [DllImport("user32.dll")]
        private static extern bool AllowSetForegroundWindow(uint processId);

        [STAThread]
        private static void Main()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            try
            {
                string name = @"Local\Snipdew." + WindowsIdentity.GetCurrent().User.Value;
                bool first;
                using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, name + ".show"))
                using (Mutex instance = new Mutex(true, name + ".app", out first))
                {
                    if (!first)
                    {
                        // A second double-click wakes the existing editor, including a minimized one.
                        uint pid;
                        IntPtr handle = FindWindow(null, Title);
                        if (handle != IntPtr.Zero && GetWindowThreadProcessId(handle, out pid) != 0)
                            AllowSetForegroundWindow(pid);
                        show.Set();
                        return;
                    }
                    AppDomain.CurrentDomain.AssemblyResolve += ResolveSdk;
                    string data = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    if (String.IsNullOrEmpty(data)) throw new IOException("LOCALAPPDATA");
                    Run(Path.Combine(data, "Snipdew"), show);
                }
            }
            catch (Exception ex)
            {
                string message = Chinese
                    ? "拾词无法启动，请检查本地文件夹是否可写，或重新下载完整的应用程序。"
                    : "Snipdew could not start. Check access to your local app folder or download a fresh copy.";
                MessageBox.Show(message + "\n\n" + ex.GetType().Name, Title, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void Run(string data, EventWaitHandle show)
        {
            using (Window window = new Window(data))
            {
                window.CreateControl();
                IntPtr handle = window.Handle;
                RegisteredWaitHandle listener = ThreadPool.RegisterWaitForSingleObject(show, delegate
                {
                    try { window.BeginInvoke(new Action(window.BringBack)); }
                    catch (InvalidOperationException) { /* Closing. */ }
                }, null, Timeout.Infinite, false);
                try { Application.Run(window); }
                finally { listener.Unregister(null); }
            }
        }

        internal static Stream Resource(string name)
        {
            Stream stream = typeof(Program).Assembly.GetManifestResourceStream(name);
            if (stream == null) throw new InvalidDataException(name);
            return stream;
        }

        internal static Assembly ResolveSdk(object sender, ResolveEventArgs args)
        {
            string name = new AssemblyName(args.Name).Name;
            if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
            lock (Embedded)
            {
                Assembly assembly;
                if (Embedded.TryGetValue(name, out assembly)) return assembly;
                using (Stream bundle = Resource("Snipdew.Bundle"))
                using (ZipArchive archive = new ZipArchive(bundle, ZipArchiveMode.Read))
                using (Stream dll = archive.GetEntry("sdk/" + name + ".dll").Open())
                using (MemoryStream copy = new MemoryStream())
                {
                    dll.CopyTo(copy);
                    assembly = Assembly.Load(copy.ToArray());
                    Embedded.Add(name, assembly);
                    return assembly;
                }
            }
        }
    }

    internal sealed class Assets
    {
        internal const string Prefix = "v-" + Build.Id;
        internal readonly string DirectoryPath;
        internal readonly string WebRoot;
        private readonly HashSet<string> folders = new HashSet<string>(StringComparer.OrdinalIgnoreCase);

        internal Assets(string data)
        {
            DirectoryPath = Path.Combine(data, "App", Build.Id);
            WebRoot = Path.Combine(DirectoryPath, "web");
        }

        // The origin and profile persist across releases. Each build has a distinct URL path.
        internal void Prepare()
        {
            using (Stream file = Program.Resource("Snipdew.Bundle"))
            using (ZipArchive archive = new ZipArchive(file, ZipArchiveMode.Read))
            using (StreamReader reader = new StreamReader(archive.GetEntry("checksums").Open()))
            {
                string line;
                while ((line = reader.ReadLine()) != null)
                {
                    string[] fields = line.Split('\t');
                    if (fields.Length != 2 || fields[0].Length != 64) throw new InvalidDataException();
                    string name = fields[1];
                    string relative = name.StartsWith("site/", StringComparison.Ordinal)
                        ? "web/" + Prefix + "/" + name.Substring(5)
                        : name;
                    string path = Path.GetFullPath(Path.Combine(DirectoryPath, relative.Replace('/', '\\')));
                    if (!path.StartsWith(DirectoryPath + "\\", StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException();
                    EnsureDirectory(Path.GetDirectoryName(path));
                    if (File.Exists(path))
                    {
                        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) throw new IOException();
                        if (Digest(path) == fields[0]) continue;
                    }
                    WriteVerified(archive.GetEntry(name), path, fields[0]);
                }
            }
        }

        private void EnsureDirectory(string path)
        {
            if (!folders.Add(path)) return;
            if (path.Length > DirectoryPath.Length) EnsureDirectory(Path.GetDirectoryName(path));
            if ((Directory.CreateDirectory(path).Attributes & FileAttributes.ReparsePoint) != 0) throw new IOException();
        }

        private static string Digest(string path)
        {
            using (Stream stream = File.OpenRead(path))
            using (SHA256 sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
        }

        private static void WriteVerified(ZipArchiveEntry entry, string path, string expected)
        {
            string temp = path + "." + Path.GetRandomFileName();
            try
            {
                using (Stream input = entry.Open())
                using (Stream output = File.Open(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None))
                    input.CopyTo(output);
                if (Digest(temp) != expected) throw new InvalidDataException();
                if (File.Exists(path)) File.Replace(temp, path, null);
                else File.Move(temp, path);
            }
            finally
            {
                if (File.Exists(temp)) File.Delete(temp);
            }
        }
    }
}
