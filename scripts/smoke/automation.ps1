param([Parameter(Mandatory)][int]$ProcessId)

$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -Namespace Native -Name Window -MemberDefinition @'
[DllImport("user32.dll")]
public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
'@

$Element = [System.Windows.Automation.AutomationElement]
$Scope = [System.Windows.Automation.TreeScope]
$Condition = [System.Windows.Automation.PropertyCondition]
$KeyDown = 0x100
$KeyUp = 0x101
$Character = 0x102
$WindowClass = 'Zed::Window'

function Find-Window {
    $isOurs = [System.Windows.Automation.AndCondition]::new(
        $Condition::new($Element::ProcessIdProperty, $ProcessId),
        $Condition::new($Element::ClassNameProperty, $WindowClass))
    $Element::RootElement.FindFirst($Scope::Children, $isOurs)
}

function Find-Element([string]$Id) {
    $window = Find-Window
    if (!$window) { throw 'The window is hidden' }
    $element = $window.FindFirst($Scope::Descendants, $Condition::new($Element::AutomationIdProperty, $Id))
    if (!$element) { throw "$Id is not on the screen" }
    $element
}

function Get-Pattern($Element, $Type) {
    $pattern = $null
    if ($Element.TryGetCurrentPattern($Type::Pattern, [ref]$pattern)) { $pattern }
}

function Invoke-Element([string]$Id) {
    $element = Find-Element $Id
    $invoke = Get-Pattern $element ([System.Windows.Automation.InvokePattern])
    if ($invoke) { return $invoke.Invoke() }
    $expand = Get-Pattern $element ([System.Windows.Automation.ExpandCollapsePattern])
    if (!$expand) { throw "$Id cannot be pressed" }
    if ($expand.Current.ExpandCollapseState -eq 'Expanded') { $expand.Collapse() } else { $expand.Expand() }
}

function Send-Message([uint32]$Message, [int]$Value) {
    $window = [IntPtr](Find-Window).Current.NativeWindowHandle
    [void][Native.Window]::PostMessage($window, $Message, [IntPtr]$Value, [IntPtr]1)
}

function Invoke-Request($Request) {
    switch ($Request.action) {
        'isVisible' { [bool](Find-Window) }
        'exists' { try { [bool](Find-Element $Request.id) } catch { $false } }
        'box' {
            $box = (Find-Element $Request.id).Current.BoundingRectangle
            @{ left = $box.Left; right = $box.Right }
        }
        'press' { Invoke-Element $Request.id }
        'focus' { (Find-Element $Request.id).SetFocus() }
        'value' { (Get-Pattern (Find-Element $Request.id) ([System.Windows.Automation.ValuePattern])).Current.Value }
        'fill' { (Get-Pattern (Find-Element $Request.id) ([System.Windows.Automation.ValuePattern])).SetValue($Request.text) }
        'type' { foreach ($letter in $Request.text.ToCharArray()) { Send-Message $Character ([int]$letter) } }
        'key' { Send-Message $KeyDown $Request.key; Send-Message $KeyUp $Request.key }
        'texts' {
            $names = [System.Windows.Automation.CacheRequest]::new()
            $names.Add($Element::NameProperty)
            $caching = $names.Activate()
            try {
                $all = (Find-Window).FindAll($Scope::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
                @($all | ForEach-Object { $_.Cached.Name } | Where-Object { $_ }) -join "`n"
            } finally { $caching.Dispose() }
        }
    }
}

while ($null -ne ($line = [Console]::In.ReadLine())) {
    $answer = try { @{ result = Invoke-Request ($line | ConvertFrom-Json) } } catch { @{ error = "$_" } }
    [Console]::Out.WriteLine(($answer | ConvertTo-Json -Compress))
}
