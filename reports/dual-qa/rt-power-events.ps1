# Read the local System channel only. Do not copy unrelated event payloads.
[CmdletBinding(DefaultParameterSetName='Head')]
param(
  [Parameter(Mandatory,ParameterSetName='Head')][switch]$Head,
  [Parameter(Mandatory,ParameterSetName='Since')][DateTimeOffset]$Since,
  [Parameter(Mandatory,ParameterSetName='Anchor')][long]$Anchor
)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
if(!$IsWindows){throw 'Requires Windows PowerShell 7'}
$channel=Get-WinEvent -ListLog System
if(!$channel.IsEnabled -or !$channel.RecordCount){throw 'System log disabled or empty'}
$hostBytes=[Text.Encoding]::UTF8.GetBytes([Environment]::MachineName)
$machine=[Convert]::ToHexString([Security.Cryptography.SHA256]::HashData($hostBytes))
$records=[System.Collections.Generic.List[object]]::new()
$query=[System.Diagnostics.Eventing.Reader.EventLogQuery]::new('System',[System.Diagnostics.Eventing.Reader.PathType]::LogName)
$query.ReverseDirection=$true
$query.TolerateQueryErrors=$false
$started=[DateTimeOffset]::UtcNow.ToString('o')
$readStart=[Environment]::TickCount64
$reader=[System.Diagnostics.Eventing.Reader.EventLogReader]::new($query)
try{
  while($true){
    $event=$reader.ReadEvent()
    if($null -eq $event){break}
    try{
      if($event.LogName -ne 'System' -or !$event.TimeCreated -or !$event.RecordId){throw 'Incomplete event header'}
      $created=$event.TimeCreated.ToUniversalTime()
      $row=[ordered]@{record=$event.RecordId;time=$created.ToString('o');provider=$event.ProviderName;id=$event.Id}
      if($event.ProviderName -eq 'Microsoft-Windows-Kernel-General' -and $event.Id -eq 1){
        $xml=[xml]$event.ToXml()
        foreach($value in $xml.Event.EventData.Data){
          $name=$value.GetAttribute('Name')
          if($name -in 'OldTime','NewTime'){$row[$name]=$value.InnerText}
        }
      }
      $records.Add($row)
      if($Head -or ($Anchor -and $event.RecordId -le $Anchor) -or
         ($PSCmdlet.ParameterSetName -eq 'Since' -and $created -lt $Since.UtcDateTime)){break}
      if($records.Count -ge 100000){throw 'System log audit exceeds capture limit'}
    }finally{$event.Dispose()}
  }
}finally{$reader.Dispose()}
$readEnd=[Environment]::TickCount64
$ended=[DateTimeOffset]::UtcNow.ToString('o')
[ordered]@{channel='System';machine=$machine;enabled=$channel.IsEnabled;started=$started;ended=$ended
  readStart=$readStart;readEnd=$readEnd;records=$records} | ConvertTo-Json -Depth 6 -Compress
