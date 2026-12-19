# Put one running process (and every process it starts afterwards) into a Windows
# job object with an OS-enforced CPU ceiling and a below-normal priority class.
# Chromium resets its own GPU process priority and affinity, but it cannot leave
# or loosen the job. Prints "ready" once the limit is active, then waits for the
# process to exit; closing the job afterwards ends any browser it left behind.
#
#   powershell -NoProfile -File scripts/win-cpu-cap.ps1 -ProcessId <pid> -Percent 50
param(
  [Parameter(Mandatory)][int]$ProcessId,
  [Parameter(Mandatory)][ValidateRange(1, 100)][int]$Percent
)
$ErrorActionPreference = 'Stop'

Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;

public static class EmberCpuCap {
  [StructLayout(LayoutKind.Sequential)]
  struct BasicLimit {
    public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
    public uint LimitFlags;
    public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
    public uint ActiveProcessLimit;
    public UIntPtr Affinity;
    public uint PriorityClass, SchedulingClass;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct IoCounters { public ulong a, b, c, d, e, f; }
  [StructLayout(LayoutKind.Sequential)]
  struct ExtendedLimit {
    public BasicLimit Basic;
    public IoCounters Io;
    public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
  }
  [StructLayout(LayoutKind.Sequential)]
  struct CpuRate { public uint ControlFlags, CpuRateValue; }

  [DllImport("kernel32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  static extern IntPtr CreateJobObject(IntPtr attributes, string name);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll", SetLastError = true)]
  static extern IntPtr OpenProcess(uint access, bool inherit, int pid);

  const int ExtendedLimitInformation = 9, CpuRateControlInformation = 15;
  const uint LimitPriorityClass = 0x20, LimitKillOnJobClose = 0x2000;
  const uint BelowNormalPriorityClass = 0x4000;
  const uint CpuRateEnable = 0x1, CpuRateHardCap = 0x4;
  const uint ProcessSetQuota = 0x0100, ProcessTerminate = 0x0001;

  static void Set<T>(IntPtr job, int infoClass, T value) {
    int size = Marshal.SizeOf(typeof(T));
    IntPtr buffer = Marshal.AllocHGlobal(size);
    try {
      Marshal.StructureToPtr(value, buffer, false);
      if (!SetInformationJobObject(job, infoClass, buffer, (uint)size))
        throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    } finally { Marshal.FreeHGlobal(buffer); }
  }

  // Returns the job handle; keep it open for as long as the limit should hold.
  public static IntPtr Limit(int pid, int percent) {
    IntPtr job = CreateJobObject(IntPtr.Zero, null);
    if (job == IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    var limit = new ExtendedLimit();
    limit.Basic.LimitFlags = LimitPriorityClass | LimitKillOnJobClose;
    limit.Basic.PriorityClass = BelowNormalPriorityClass;
    Set(job, ExtendedLimitInformation, limit);
    // CpuRate is in 1/100 of a percent of all processors' cycles.
    Set(job, CpuRateControlInformation, new CpuRate { ControlFlags = CpuRateEnable | CpuRateHardCap, CpuRateValue = (uint)(percent * 100) });
    IntPtr process = OpenProcess(ProcessSetQuota | ProcessTerminate, false, pid);
    if (process == IntPtr.Zero || !AssignProcessToJobObject(job, process))
      throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
    return job;
  }
}
'@

$target = [System.Diagnostics.Process]::GetProcessById($ProcessId)
$job = [EmberCpuCap]::Limit($ProcessId, $Percent)
[Console]::Out.WriteLine('ready')
[Console]::Out.Flush()
$target.WaitForExit()
# Exiting closes the last job handle: kill-on-close ends anything still inside.
$null = $job
