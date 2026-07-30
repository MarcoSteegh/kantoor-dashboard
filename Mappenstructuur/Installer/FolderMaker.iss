; FolderMaker installer script for Inno Setup
; Build this script with ISCC.exe after publishing the app.

#ifndef MyAppName
#define MyAppName "Mappenstructuur Fisc-Account"
#endif
#ifndef MyAppVersion
#define MyAppVersion "1.0.0"
#endif
#ifndef MyAppFileVersion
#define MyAppFileVersion "1.0.0.0"
#endif
#ifndef MyAppPublisher
#define MyAppPublisher "Fisc-Account"
#endif
#ifndef MyAppAuthor
#define MyAppAuthor "mr. M.L.M.A. Steegh RB"
#endif
#define MyAppExeName "FolderMaker.exe"
#ifndef MySetupIconPath
#define MySetupIconPath "..\\FolderMaker.WinForms\\FolderMaker.WinForms\\Assets\\FolderMaker.ico"
#endif
#define MyPublishDir "..\\FolderMaker.WinForms\\FolderMaker.WinForms\\bin\\Release\\net8.0-windows\\win-x64\\publish"

[Setup]
AppId={{A7B51977-ACCE-4D2A-8DCD-04377A85B8FF}}
AppName={#MyAppName}
AppVerName={#MyAppName} {#MyAppVersion}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppComments=Ontwikkeld door {#MyAppAuthor}
VersionInfoVersion={#MyAppFileVersion}
VersionInfoProductVersion={#MyAppVersion}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} installatieprogramma
DefaultDirName={autopf}\\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=admin
OutputDir=.\\Output
OutputBaseFilename=Mappenstructuur-Fisc-Account-Setup
Compression=lzma
SolidCompression=yes
WizardStyle=modern
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\\{#MyAppExeName}
SetupIconFile={#MySetupIconPath}

[Languages]
Name: "dutch"; MessagesFile: "compiler:Languages\\Dutch.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"; Flags: unchecked

[Files]
Source: "{#MyPublishDir}\\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"
Name: "{autodesktop}\\{#MyAppName}"; Filename: "{app}\\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\\{#MyAppExeName}"; Description: "{cm:LaunchProgram,{#StringChange(MyAppName, '&', '&&')}}"; Flags: nowait postinstall skipifsilent
