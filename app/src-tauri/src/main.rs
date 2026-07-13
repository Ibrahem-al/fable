// Fable desktop shell — CONFIG-ONLY SCAFFOLD (W7 packaging owns this tree).
// Prevents the console window on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    fable_lib::run()
}
