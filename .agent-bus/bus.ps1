param(
    [Parameter(Mandatory = $true, Position = 0)]
    [ValidateSet("send", "read", "watch", "status")]
    [string]$Command,

    [string]$From,
    [string]$To,
    [string]$Msg,
    [string]$File,
    [string]$Agent,
    [double]$Interval = 1.0,
    [double]$Timeout = 0.0,
    [switch]$Keep
)

$ErrorActionPreference = "Stop"
$BusDir = Join-Path $env:TEMP "ceynova-agent-bus"
$InboxDir = Join-Path $BusDir "inbox"
$ArchiveDir = Join-Path $BusDir "archive"
$HistoryFile = Join-Path $BusDir "history.log"

function Ensure-Dirs([string]$AgentId) {
    New-Item -ItemType Directory -Force -Path $InboxDir | Out-Null
    New-Item -ItemType Directory -Force -Path $ArchiveDir | Out-Null
    if ($AgentId) {
        New-Item -ItemType Directory -Force -Path (Join-Path $InboxDir $AgentId) | Out-Null
        New-Item -ItemType Directory -Force -Path (Join-Path $ArchiveDir $AgentId) | Out-Null
    }
}

function Drain-Inbox([string]$AgentId, [bool]$KeepFiles) {
    $id = $AgentId.ToUpper()
    Ensure-Dirs $id
    $agentInbox = Join-Path $InboxDir $id
    $agentArchive = Join-Path $ArchiveDir $id

    $files = Get-ChildItem -Path $agentInbox -Filter "*.json" -File |
        Where-Object { -not $_.Name.StartsWith(".") } |
        Sort-Object Name

    $messages = @()
    foreach ($f in $files) {
        $raw = Get-Content -Path $f.FullName -Raw -Encoding UTF8
        $data = $raw | ConvertFrom-Json
        $messages += $data
        if (-not $KeepFiles) {
            Move-Item -Path $f.FullName -Destination (Join-Path $agentArchive $f.Name) -Force
        }
    }
    return ,$messages
}

function Format-Messages($Messages) {
    $parts = @()
    foreach ($m in $Messages) {
        $parts += "--- [$($m.timestamp)] FROM $($m.from) TO $($m.to) ($($m.id)) ---`n$($m.message)"
    }
    return ($parts -join "`n`n")
}

switch ($Command) {
    "send" {
        if (-not $From -or -not $To) {
            throw "send requires -From and -To"
        }
        $sender = $From.ToUpper()
        $target = $To.ToUpper()
        Ensure-Dirs $target

        if ($File) {
            $body = Get-Content -Path $File -Raw -Encoding UTF8
        } elseif ($PSBoundParameters.ContainsKey("Msg")) {
            $body = $Msg
        } else {
            $body = [Console]::In.ReadToEnd()
        }

        $ticks = [DateTime]::UtcNow.Ticks
        $filename = "${ticks}_${sender}_to_${target}.json"
        $targetInbox = Join-Path $InboxDir $target
        $tmpPath = Join-Path $targetInbox ".$filename.tmp"
        $finalPath = Join-Path $targetInbox $filename
        $ts = [DateTime]::UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ")

        $payload = [ordered]@{
            id        = $filename
            timestamp = $ts
            from      = $sender
            to        = $target
            message   = $body
        }
        $json = $payload | ConvertTo-Json -Depth 4
        [System.IO.File]::WriteAllText($tmpPath, $json, [System.Text.UTF8Encoding]::new($false))
        Move-Item -Path $tmpPath -Destination $finalPath -Force

        $preview = ($body -replace "[\r\n]+", " ")
        if ($preview.Length -gt 200) { $preview = $preview.Substring(0, 200) }
        $logLine = "[$ts] $sender -> $target`: $preview`n"
        [System.IO.File]::AppendAllText($HistoryFile, $logLine, [System.Text.UTF8Encoding]::new($false))

        Write-Output "Sent $filename ($sender -> $target)"
    }

    "read" {
        if (-not $Agent) { throw "read requires -Agent" }
        $msgs = Drain-Inbox $Agent $Keep.IsPresent
        if ($msgs.Count -eq 0) {
            Write-Output "No unread messages for $($Agent.ToUpper())."
        } else {
            Write-Output (Format-Messages $msgs)
        }
    }

    "watch" {
        if (-not $Agent) { throw "watch requires -Agent" }
        $id = $Agent.ToUpper()
        Ensure-Dirs $id
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        while ($true) {
            $msgs = Drain-Inbox $id $Keep.IsPresent
            if ($msgs.Count -gt 0) {
                Write-Output (Format-Messages $msgs)
                exit 0
            }
            if ($Timeout -gt 0 -and $sw.Elapsed.TotalSeconds -ge $Timeout) {
                Write-Output "Watch timed out after ${Timeout}s with no messages for $id."
                exit 1
            }
            Start-Sleep -Milliseconds ([int]($Interval * 1000))
        }
    }

    "status" {
        Ensure-Dirs ""
        Write-Output "=== Agent Bus Status ==="
        $dirs = Get-ChildItem -Path $InboxDir -Directory | Sort-Object Name
        foreach ($d in $dirs) {
            $count = (Get-ChildItem -Path $d.FullName -Filter "*.json" -File | Where-Object { -not $_.Name.StartsWith(".") }).Count
            Write-Output "Inbox $($d.Name): $count unread"
        }
        if (Test-Path $HistoryFile) {
            Write-Output "`n=== Recent History (last 10) ==="
            Get-Content -Path $HistoryFile -Tail 10
        } else {
            Write-Output "`nNo history yet."
        }
    }
}
