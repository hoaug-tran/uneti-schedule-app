use std::{env, fs, path::Path};

const COMPANY: &str = "hoaug";
const PRODUCT: &str = "Widget lịch học UNETI";
const ICON: &str = "resources/icon.ico";

fn main() {
    println!("cargo:rerun-if-changed={ICON}");
    let script = Path::new(&variable("OUT_DIR")).join("app.rc");
    fs::write(&script, resource_script()).expect("resource script is written");
    embed_resource::compile(&script, embed_resource::NONE)
        .manifest_optional()
        .expect("icon and version are embedded");
}

fn variable(name: &str) -> String {
    env::var(name).unwrap_or_else(|_| panic!("{name} is set by cargo"))
}

fn resource_script() -> String {
    let icon = Path::new(&variable("CARGO_MANIFEST_DIR")).join(ICON);
    let icon = icon.display().to_string().replace('\\', "\\\\");
    let version = variable("CARGO_PKG_VERSION");
    let numbers = ["MAJOR", "MINOR", "PATCH"]
        .map(|part| variable(&format!("CARGO_PKG_VERSION_{part}")))
        .join(",");
    format!(
        r#"#pragma code_page(65001)
1 ICON "{icon}"
1 VERSIONINFO
FILEVERSION {numbers},0
PRODUCTVERSION {numbers},0
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904B0"
    BEGIN
      VALUE "CompanyName", "{COMPANY}"
      VALUE "FileDescription", "{PRODUCT}"
      VALUE "FileVersion", "{version}"
      VALUE "ProductName", "{PRODUCT}"
      VALUE "ProductVersion", "{version}"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0409, 1200
  END
END
"#
    )
}
