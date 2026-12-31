[Setup]
AppId={{37E1B491-0F84-4A85-856E-5CA9A1C2A7F9}
AppName=Machayenge
AppVersion={#ReleaseVersion}
VersionInfoVersion={#ReleaseVersion}.0
DefaultDirName={localappdata}\Programs\Machayenge
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\Machayenge.exe
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#SourceDirPath}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\Machayenge"; Filename: "{app}\Machayenge.exe"
Name: "{userdesktop}\Machayenge"; Filename: "{app}\Machayenge.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Machayenge.exe"; Description: "Launch Machayenge"; Flags: nowait postinstall skipifsilent
