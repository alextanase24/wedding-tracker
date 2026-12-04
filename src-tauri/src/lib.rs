mod commands;
pub mod db;
pub mod error;
pub mod models;
pub mod repos;
pub mod validation;

use tauri::Manager;

use repos::{SettingsRepo, SqliteSettingsRepo};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let app = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(tauri_plugin_opener::init())
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init())
    .setup(|app| {
      app.handle().plugin(
        tauri_plugin_log::Builder::default()
          .level(log::LevelFilter::Info)
          .build(),
      )?;

      // Baza de date stă în directorul de date al aplicației.
      let data_dir = app.path().app_data_dir()?;
      std::fs::create_dir_all(&data_dir)?;
      let database = db::Db::open(&data_dir.join("wedding-tracker.db"))?;
      app.manage(database);
      Ok(())
    })
    .invoke_handler(tauri::generate_handler![
      commands::nomenclature_list,
      commands::nomenclature_create,
      commands::nomenclature_update,
      commands::nomenclature_soft_delete,
      commands::nomenclature_move,
      commands::nomenclature_reorder,
      commands::nomenclature_reassign_delete,
      commands::events_list,
      commands::events_create,
      commands::events_update,
      commands::events_delete,
      commands::settings_get,
      commands::settings_set,
      commands::data_export,
      commands::data_import,
      commands::guests_list,
      commands::guests_get,
      commands::guests_create,
      commands::guests_update,
      commands::guests_soft_delete,
      commands::guests_restore,
      commands::guests_bulk_soft_delete,
      commands::guests_create_plus_one,
      commands::guests_set_tags,
      commands::households_list,
      commands::households_create,
      commands::households_rename,
      commands::households_delete,
      commands::invitations_list_for_guest,
      commands::invitations_set_events,
      commands::invitations_update,
      commands::invitations_bulk_update_by_household,
      commands::itinerary_list,
      commands::itinerary_create,
      commands::itinerary_update,
      commands::itinerary_soft_delete,
      commands::itinerary_restore,
      commands::itinerary_reorder,
      commands::itinerary_sort_by_time,
      commands::vendors_list,
      commands::vendors_get,
      commands::vendors_create,
      commands::vendors_update,
      commands::vendors_delete,
      commands::expenses_list,
      commands::expenses_get,
      commands::expenses_create,
      commands::expenses_update,
      commands::expenses_soft_delete,
      commands::expenses_restore,
      commands::expenses_bulk_soft_delete,
      commands::expenses_totals,
      commands::expense_payments_list,
      commands::expense_payments_create,
      commands::expense_payments_update,
      commands::expense_payments_delete,
      commands::expense_payments_mark_paid,
      commands::tasks_list,
      commands::tasks_get,
      commands::tasks_create,
      commands::tasks_update,
      commands::tasks_toggle_done,
      commands::tasks_soft_delete,
      commands::tasks_restore,
      commands::tasks_bulk_soft_delete,
      commands::tasks_bulk_mark_done,
      commands::tasks_summary,
      commands::gifts_list,
      commands::gifts_get,
      commands::gifts_create,
      commands::gifts_update,
      commands::gifts_soft_delete,
      commands::gifts_restore,
      commands::gifts_bulk_soft_delete,
      commands::gifts_bulk_set_event,
      commands::gifts_summary,
      commands::menu_list,
      commands::menu_create,
      commands::menu_update,
      commands::menu_delete,
      commands::menu_restore,
      commands::menu_set_tags,
      commands::menu_reorder,
      commands::menu_summary,
      commands::seating_tables_list,
      commands::seating_tables_create,
      commands::seating_duplicate_table,
      commands::seating_tables_update,
      commands::seating_tables_delete,
      commands::seating_tables_restore,
      commands::seating_guests,
      commands::seating_move,
      commands::seating_unseat,
      commands::seating_seat_first_free,
      commands::seating_seat_group,
      commands::seating_apply,
      commands::seating_summary,
      commands::seating_layout_sides,
      commands::seating_set_seat_position,
      commands::seating_reset_layout,
      commands::seating_set_table_position
    ])
    .build(tauri::generate_context!())
    .expect("error while building tauri application");

  // Închiderea normală lasă un marker pentru a nu restaura selecția la următoarea pornire.
  app.run(|handle, event| {
    if let tauri::RunEvent::Exit = event {
      let database = handle.state::<db::Db>();
      let _ = SqliteSettingsRepo::new(&database).set("clean_exit", "true");
    }
  });
}
