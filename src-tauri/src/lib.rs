use serde::Serialize;

#[derive(Serialize)]
struct StudioInfo {
    name: &'static str,
    version: &'static str,
    platform: &'static str,
}

#[tauri::command]
fn get_studio_info() -> StudioInfo {
    StudioInfo {
        name: "SoroCrew Studio",
        version: env!("CARGO_PKG_VERSION"),
        platform: std::env::consts::OS,
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![get_studio_info])
        .run(tauri::generate_context!())
        .expect("error while running SoroCrew Studio desktop application");
}
