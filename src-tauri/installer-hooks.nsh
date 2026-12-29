!define ELECTRON_UPDATER_RELAUNCH_FLAG "--force-run"

!macro NSIS_HOOK_POSTINSTALL
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "${ELECTRON_UPDATER_RELAUNCH_FLAG}" $R1
  ${IfNot} ${Errors}
    nsis_tauri_utils::RunAsUser "$INSTDIR\${MAINBINARYNAME}.exe" ""
  ${EndIf}
!macroend
