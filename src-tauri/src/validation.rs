use crate::error::AppError;

/// Lungimea maximă a numelui unui invitat.
pub const MAX_GUEST_NAME_LENGTH: usize = 100;

/// Lungimea maximă a telefonului unui invitat.
pub const MAX_GUEST_PHONE_LENGTH: usize = 40;

/// Lungimea maximă a adresei de e-mail.
pub const MAX_GUEST_EMAIL_LENGTH: usize = 254;

/// Lungimea maximă a notelor unui invitat.
pub const MAX_GUEST_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a notelor alimentare.
pub const MAX_DIETARY_NOTES_LENGTH: usize = 1000;

/// Lungimea maximă a numelui unui grup de invitați.
pub const MAX_HOUSEHOLD_NAME_LENGTH: usize = 120;

/// Lungimea maximă a numelui unui eveniment.
pub const MAX_EVENT_NAME_LENGTH: usize = 80;

/// Lungimea maximă a locației unui eveniment.
pub const MAX_EVENT_LOCATION_LENGTH: usize = 200;

/// Lungimea maximă a titlului unui punct din program.
pub const MAX_ITINERARY_TITLE_LENGTH: usize = 160;

/// Lungimea maximă a locației unui punct din program.
pub const MAX_ITINERARY_LOCATION_LENGTH: usize = 200;

/// Lungimea maximă a responsabilului unui punct din program.
pub const MAX_ITINERARY_RESPONSIBLE_LENGTH: usize = 120;

/// Lungimea maximă a notelor unui punct din program.
pub const MAX_ITINERARY_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a notelor unei invitații.
pub const MAX_INVITATION_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a numelui unui furnizor.
pub const MAX_VENDOR_NAME_LENGTH: usize = 120;

/// Lungimea maximă a titlului unei cheltuieli.
pub const MAX_EXPENSE_TITLE_LENGTH: usize = 160;

/// Lungimea maximă a notelor unei cheltuieli sau ale unei plăți.
pub const MAX_EXPENSE_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a titlului unei sarcini.
pub const MAX_TASK_TITLE_LENGTH: usize = 160;

/// Lungimea maximă a notelor unei sarcini.
pub const MAX_TASK_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a numelui unui donator liber.
pub const MAX_GIFT_GIVER_NAME_LENGTH: usize = 120;

/// Lungimea maximă a descrierii unui cadou.
pub const MAX_GIFT_DESCRIPTION_LENGTH: usize = 300;

/// Lungimea maximă a notelor unui cadou.
pub const MAX_GIFT_NOTES_LENGTH: usize = 2000;

/// Lungimea maximă a numelui unui element din meniu.
pub const MAX_MENU_ITEM_NAME_LENGTH: usize = 120;

/// Lungimea maximă a descrierii unui element din meniu.
pub const MAX_MENU_DESCRIPTION_LENGTH: usize = 300;

/// Lungimea maximă a unității de măsură a unui element din meniu.
pub const MAX_MENU_UNIT_LENGTH: usize = 20;

/// Lungimea maximă a numelui unei mese.
pub const MAX_SEATING_TABLE_NAME_LENGTH: usize = 120;

/// Formele acceptate ale unei mese.
pub const SEATING_SHAPES: [&str; 5] = ["round", "oval", "square", "rectangle", "head"];

/// Numărul minim de locuri pe o masă.
pub const MIN_SEATING_SEATS: i64 = 2;

/// Numărul maxim de locuri pe o masă.
pub const MAX_SEATING_SEATS: i64 = 20;

/// Suma maximă în subunități (zecimi de leu), pentru a prinde erorile de unitate.
pub const MAX_MONEY_SUBUNITS: i64 = 1_000_000_000_000;

/// Lungimea maximă a etichetei unei valori de nomenclator.
pub const MAX_NOMENCLATURE_LABEL_LENGTH: usize = 80;

/// Lungimea maximă a codului unei valori de nomenclator.
pub const MAX_NOMENCLATURE_CODE_LENGTH: usize = 80;

/// Tipurile de nomenclator acceptate de server.
pub const NOMENCLATURE_KINDS: [&str; 14] = [
  "invitation_status",
  "invitation_channel",
  "guest_type",
  "side",
  "expense_category",
  "vendor_type",
  "task_category",
  "payment_status",
  "food_type",
  "drink_type",
  "payer",
  "gift_type",
  "dietary_tag",
  "group",
];

/// Lungimea maximă a cheii unei setări.
pub const MAX_SETTINGS_KEY_LENGTH: usize = 64;

/// Dimensiunea maximă a valorii unei setări, în octeți (64 KiB).
pub const MAX_SETTINGS_VALUE_BYTES: usize = 64 * 1024;

/// Cheile de setări acceptate de server, exact cele scrise de interfață.
pub const SETTINGS_ALLOWED_KEYS: [&str; 8] = [
  "theme",
  "scale",
  "i18n",
  "clean_exit",
  "custom_colors_primary",
  "custom_colors_secondary",
  "last_event_id",
  "currency",
];

/// Verifică lungimea unui text normalizat, cu numele câmpului în mesaj.
fn ensure_max_chars(value: &str, max: usize, field: &str) -> Result<(), AppError> {
  if value.chars().count() > max {
    return Err(AppError::validation(format!(
      "{field} poate avea cel mult {max} de caractere."
    )));
  }
  Ok(())
}

/// Verifică un text opțional: gol după trim devine `None`, altfel lungimea este limitată.
pub fn validate_optional_text(
  value: Option<&str>,
  max: usize,
  field: &str,
) -> Result<Option<String>, AppError> {
  match value.map(str::trim) {
    Some(text) if !text.is_empty() => {
      ensure_max_chars(text, max, field)?;
      Ok(Some(text.to_string()))
    }
    _ => Ok(None),
  }
}

/// Verifică o etichetă: obligatorie, fără spații la capete.
pub fn validate_label(label: &str) -> Result<String, AppError> {
  let trimmed = label.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Eticheta este obligatorie."));
  }
  Ok(trimmed.to_string())
}

/// Verifică eticheta unei valori de nomenclator: obligatorie și lungime limitată.
pub fn validate_nomenclature_label(label: &str) -> Result<String, AppError> {
  let trimmed = validate_label(label)?;
  ensure_max_chars(&trimmed, MAX_NOMENCLATURE_LABEL_LENGTH, "Eticheta")?;
  Ok(trimmed)
}

/// Verifică numele unui invitat: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_guest_name(name: &str) -> Result<String, AppError> {
  let trimmed = name.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Numele invitatului este obligatoriu."));
  }
  ensure_max_chars(trimmed, MAX_GUEST_NAME_LENGTH, "Numele invitatului")?;
  Ok(trimmed.to_string())
}

/// Verifică numele unui grup de invitați: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_household_name(name: &str) -> Result<String, AppError> {
  let trimmed = name.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Numele grupului este obligatoriu."));
  }
  ensure_max_chars(trimmed, MAX_HOUSEHOLD_NAME_LENGTH, "Numele grupului")?;
  Ok(trimmed.to_string())
}

/// Verifică numele unui eveniment: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_event_name(name: &str) -> Result<String, AppError> {
  let trimmed = name.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Numele evenimentului este obligatoriu."));
  }
  ensure_max_chars(trimmed, MAX_EVENT_NAME_LENGTH, "Numele evenimentului")?;
  Ok(trimmed.to_string())
}

/// Verifică numele unui element din meniu: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_menu_item_name(name: &str) -> Result<String, AppError> {
  let trimmed = name.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation(
      "Numele elementului din meniu este obligatoriu.",
    ));
  }
  ensure_max_chars(trimmed, MAX_MENU_ITEM_NAME_LENGTH, "Numele elementului din meniu")?;
  Ok(trimmed.to_string())
}

/// Verifică un cod: obligatoriu, fără spații, lungime limitată.
pub fn validate_code(code: &str) -> Result<String, AppError> {
  let trimmed = code.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Codul este obligatoriu."));
  }
  if trimmed.chars().any(char::is_whitespace) {
    return Err(AppError::validation(
      "Codul nu poate conține spații (folosește snake_case).",
    ));
  }
  ensure_max_chars(trimmed, MAX_NOMENCLATURE_CODE_LENGTH, "Codul")?;
  Ok(trimmed.to_string())
}

/// Verifică tipul unei liste de nomenclator: obligatoriu și cunoscut.
pub fn validate_kind(kind: &str) -> Result<String, AppError> {
  let trimmed = kind.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Tipul listei este obligatoriu."));
  }
  if !NOMENCLATURE_KINDS.contains(&trimmed) {
    return Err(AppError::validation(format!(
      "Tipul listei „{trimmed}” nu este cunoscut."
    )));
  }
  Ok(trimmed.to_string())
}

/// Verifică o culoare hexazecimală, de forma `#rrggbb`.
pub fn validate_color(color: &str) -> Result<String, AppError> {
  let trimmed = color.trim();
  let digits = trimmed.strip_prefix('#').unwrap_or("");
  let valid = trimmed.starts_with('#')
    && digits.len() == 6
    && digits.chars().all(|c| c.is_ascii_hexdigit());
  if !valid {
    return Err(AppError::validation(
      "Culoarea trebuie să fie hexazecimală, de forma #rrggbb.",
    ));
  }
  Ok(trimmed.to_lowercase())
}

/// Verifică o cale de fișier: obligatorie și care nu indică un director.
pub fn validate_file_path(path: &str) -> Result<String, AppError> {
  let trimmed = path.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Calea fișierului este obligatorie."));
  }
  if std::path::Path::new(trimmed).is_dir() {
    return Err(AppError::validation(
      "Calea indică un director, nu un fișier.",
    ));
  }
  Ok(trimmed.to_string())
}

/// Verifică o cheie de setare: obligatorie, lungime limitată și în lista acceptată.
pub fn validate_settings_key(key: &str) -> Result<String, AppError> {
  let trimmed = key.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Cheia setării este obligatorie."));
  }
  ensure_max_chars(trimmed, MAX_SETTINGS_KEY_LENGTH, "Cheia setării")?;
  if !SETTINGS_ALLOWED_KEYS.contains(&trimmed) {
    return Err(AppError::validation(format!(
      "Cheia setării „{trimmed}” nu este acceptată."
    )));
  }
  Ok(trimmed.to_string())
}

/// Verifică dimensiunea valorii unei setări: cel mult 64 KiB.
pub fn validate_settings_value(value: &str) -> Result<(), AppError> {
  if value.len() > MAX_SETTINGS_VALUE_BYTES {
    return Err(AppError::validation(format!(
      "Valoarea setării poate avea cel mult {MAX_SETTINGS_VALUE_BYTES} octeți."
    )));
  }
  Ok(())
}

/// Verifică o dată calendaristică în format ISO `YYYY-MM-DD`.
pub fn validate_date(date: &str) -> Result<String, AppError> {
  let trimmed = date.trim();
  let parts: Vec<&str> = trimmed.split('-').collect();
  let valid_shape = parts.len() == 3
    && parts[0].len() == 4
    && parts[1].len() == 2
    && parts[2].len() == 2
    && parts.iter().all(|part| part.chars().all(|c| c.is_ascii_digit()));
  if !valid_shape {
    return Err(AppError::validation("Data trebuie să fie în format AAAA-LL-ZZ."));
  }

  let year: u32 = parts[0].parse().map_err(|_| AppError::validation("An invalid."))?;
  let month: u32 = parts[1].parse().map_err(|_| AppError::validation("Lună invalidă."))?;
  let day: u32 = parts[2].parse().map_err(|_| AppError::validation("Zi invalidă."))?;
  let leap = (year % 4 == 0 && year % 100 != 0) || year % 400 == 0;
  let days_in_month = match month {
    1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
    4 | 6 | 9 | 11 => 30,
    2 if leap => 29,
    2 => 28,
    _ => return Err(AppError::validation("Lună invalidă.")),
  };
  if day == 0 || day > days_in_month {
    return Err(AppError::validation("Zi invalidă pentru luna dată."));
  }
  Ok(trimmed.to_string())
}

/// Verifică o adresă de e-mail: o singură `@`, text înainte și după, fără spații,
/// iar domeniul trebuie să conțină un punct cu etichete nevide pe ambele părți.
pub fn validate_email(email: &str) -> Result<String, AppError> {
  let trimmed = email.trim();
  let parts: Vec<&str> = trimmed.split('@').collect();
  let domain_ok = parts.len() == 2 && {
    let labels: Vec<&str> = parts[1].split('.').collect();
    labels.len() >= 2 && labels.iter().all(|label| !label.is_empty())
  };
  let valid = parts.len() == 2
    && !parts[0].is_empty()
    && domain_ok
    && !trimmed.chars().any(char::is_whitespace);
  if !valid {
    return Err(AppError::validation("Adresa de e-mail nu este validă."));
  }
  ensure_max_chars(trimmed, MAX_GUEST_EMAIL_LENGTH, "Adresa de e-mail")?;
  Ok(trimmed.to_string())
}

/// Verifică o sumă în subunități: întreagă, nenegativă și sub limita superioară.
pub fn validate_money(amount: i64, field: &str) -> Result<i64, AppError> {
  if amount < 0 {
    return Err(AppError::validation(format!(
      "{field} nu poate fi negativă."
    )));
  }
  if amount > MAX_MONEY_SUBUNITS {
    return Err(AppError::validation(format!(
      "{field} depășește limita maximă."
    )));
  }
  Ok(amount)
}

/// Verifică un telefon: cel puțin o cifră, doar cifre, spații și semnele `+ - ( )`.
pub fn validate_phone(phone: &str) -> Result<String, AppError> {
  let trimmed = phone.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Telefonul este obligatoriu."));
  }
  let chars_ok = trimmed
    .chars()
    .all(|c| c.is_ascii_digit() || matches!(c, ' ' | '+' | '-' | '(' | ')'));
  let has_digit = trimmed.chars().any(|c| c.is_ascii_digit());
  if !chars_ok || !has_digit {
    return Err(AppError::validation(
      "Telefonul trebuie să conțină cel puțin o cifră și doar cifre, spații și + - ( ).",
    ));
  }
  ensure_max_chars(trimmed, MAX_GUEST_PHONE_LENGTH, "Telefonul")?;
  Ok(trimmed.to_string())
}

/// Verifică titlul unui punct din program: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_itinerary_title(title: &str) -> Result<String, AppError> {
  let trimmed = title.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation(
      "Titlul punctului din program este obligatoriu.",
    ));
  }
  ensure_max_chars(trimmed, MAX_ITINERARY_TITLE_LENGTH, "Titlul punctului din program")?;
  Ok(trimmed.to_string())
}

/// Verifică o oră în format strict `HH:mm`, 24h, fără spații în plus.
pub fn validate_time(value: &str) -> Result<String, AppError> {
  let bytes = value.as_bytes();
  let shape_ok = bytes.len() == 5
    && bytes[0].is_ascii_digit()
    && bytes[1].is_ascii_digit()
    && bytes[2] == b':'
    && bytes[3].is_ascii_digit()
    && bytes[4].is_ascii_digit();
  if !shape_ok {
    return Err(AppError::validation("Ora trebuie să fie în format HH:mm."));
  }
  let hours: u32 = value[0..2]
    .parse()
    .map_err(|_| AppError::validation("Ora trebuie să fie în format HH:mm."))?;
  let minutes: u32 = value[3..5]
    .parse()
    .map_err(|_| AppError::validation("Ora trebuie să fie în format HH:mm."))?;
  if hours > 23 || minutes > 59 {
    return Err(AppError::validation(
      "Ora trebuie să fie între 00:00 și 23:59.",
    ));
  }
  Ok(value.to_string())
}

/// Verifică numele unei mese: obligatoriu, fără spații la capete, lungime limitată.
pub fn validate_seating_table_name(name: &str) -> Result<String, AppError> {
  let trimmed = name.trim();
  if trimmed.is_empty() {
    return Err(AppError::validation("Numele mesei este obligatoriu."));
  }
  ensure_max_chars(trimmed, MAX_SEATING_TABLE_NAME_LENGTH, "Numele mesei")?;
  Ok(trimmed.to_string())
}

/// Verifică forma mesei: una dintre valorile acceptate.
pub fn validate_seating_shape(shape: &str) -> Result<String, AppError> {
  let trimmed = shape.trim();
  if !SEATING_SHAPES.contains(&trimmed) {
    return Err(AppError::validation("Forma mesei este invalidă."));
  }
  Ok(trimmed.to_string())
}

/// Verifică numărul de locuri al mesei: întreg, în intervalul acceptat.
pub fn validate_seating_seats(seats: i64) -> Result<i64, AppError> {
  if seats < MIN_SEATING_SEATS || seats > MAX_SEATING_SEATS {
    return Err(AppError::validation(format!(
      "Numărul de locuri trebuie să fie între {MIN_SEATING_SEATS} și {MAX_SEATING_SEATS}."
    )));
  }
  Ok(seats)
}

/// Spațiul minim dintre locuri, în procente (0..10).
pub const MIN_SEATING_GAP: i64 = 0;

/// Spațiul maxim dintre locuri, în procente.
pub const MAX_SEATING_GAP: i64 = 10;

/// Verifică spațiul dintre locuri: întreg, în intervalul acceptat.
pub fn validate_seating_gap(gap: i64) -> Result<i64, AppError> {
  if gap < MIN_SEATING_GAP || gap > MAX_SEATING_GAP {
    return Err(AppError::validation(format!(
      "Spațiul între scaune trebuie să fie între {MIN_SEATING_GAP} și {MAX_SEATING_GAP}."
    )));
  }
  Ok(gap)
}

/// Numărul maxim de locuri pe o latură a mesei.
pub const MAX_SEATING_SIDE_SEATS: i64 = 20;

/// Verifică distribuția locurilor pe părți: lungime și fiecare valoare în interval.
pub fn validate_seating_sides_shape(shape: &str, sides: &[i64]) -> Result<Vec<i64>, AppError> {
  let expected = match shape {
    "square" => 4,
    "rectangle" => 2,
    _ => {
      return Err(AppError::validation(
        "Distribuția pe părți este permisă doar pentru mese pătrate sau dreptunghice.",
      ))
    }
  };
  if sides.len() != expected {
    return Err(AppError::validation(format!(
      "Distribuția pe părți trebuie să aibă {expected} valori."
    )));
  }
  for value in sides {
    if *value < 0 || *value > MAX_SEATING_SIDE_SEATS {
      return Err(AppError::validation(format!(
        "Numărul de locuri pe o latură trebuie să fie între 0 și {MAX_SEATING_SIDE_SEATS}."
      )));
    }
  }
  Ok(sides.to_vec())
}

/// Verifică o poziție fixă: loc în interval și procente 0..100.
pub fn validate_seat_position(seat_index: i64, seats: i64, x: f64, y: f64) -> Result<(), AppError> {
  if seat_index < 0 || seat_index >= seats {
    return Err(AppError::validation("Locul ales nu există la masă."));
  }
  if !x.is_finite() || x < 0.0 || x > 100.0 || !y.is_finite() || y < 0.0 || y > 100.0 {
    return Err(AppError::validation(
      "Poziția locului trebuie să fie între 0 și 100.",
    ));
  }
  Ok(())
}

/// Rotațiile acceptate ale unei mese: multipli de 15 grade, sub 360.
pub const TABLE_ROTATION_STEP: i64 = 15;
/// Valoarea maximă a rotației unei mese.
pub const MAX_TABLE_ROTATION: i64 = 345;

/// Verifică poziția și rotația mesei pe plan: procente 0..100 și multiplu de 15.
pub fn validate_table_position(x: f64, y: f64, rotation: i64) -> Result<(), AppError> {
  if !x.is_finite() || x < 0.0 || x > 100.0 || !y.is_finite() || y < 0.0 || y > 100.0 {
    return Err(AppError::validation(
      "Poziția mesei trebuie să fie între 0 și 100.",
    ));
  }
  if rotation < 0 || rotation > MAX_TABLE_ROTATION || rotation % TABLE_ROTATION_STEP != 0 {
    return Err(AppError::validation(format!(
      "Rotația mesei trebuie să fie un multiplu de {TABLE_ROTATION_STEP} grade, \
       între 0 și {MAX_TABLE_ROTATION}."
    )));
  }
  Ok(())
}
