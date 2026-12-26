' Silent Windows launcher for the ZKTeco reverse SSH tunnel.
' The MB20-VL terminal only listens on the office LAN, so this keeps a
' reverse tunnel open from the office PC to the Deep HR server without
' leaving a visible terminal window on Windows 11.
Option Explicit

Dim shell, fso, logDir, logPath, cmd, code
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

logDir = shell.ExpandEnvironmentStrings("%USERPROFILE%") & "\.deep-hr"
If Not fso.FolderExists(logDir) Then fso.CreateFolder logDir
logPath = logDir & "\zkteco-tunnel.log"

cmd = "ssh -N -o BatchMode=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 " & _
      "-o ExitOnForwardFailure=yes -o StrictHostKeyChecking=accept-new " & _
      "-R 127.0.0.1:14370:192.168.2.201:4370 ubuntu@84.8.115.58"

Do
  WriteLog "starting ZKTeco tunnel"
  code = shell.Run(cmd, 0, True)
  WriteLog "ssh exited with " & code & "; retrying in 5s"
  WScript.Sleep 5000
Loop

Sub WriteLog(message)
  Dim stream, stamp
  stamp = Year(Now) & "-" & Right("0" & Month(Now), 2) & "-" & Right("0" & Day(Now), 2) & _
          "T" & Right("0" & Hour(Now), 2) & ":" & Right("0" & Minute(Now), 2) & ":" & Right("0" & Second(Now), 2)
  Set stream = fso.OpenTextFile(logPath, 8, True)
  stream.WriteLine stamp & " " & message
  stream.Close
End Sub
