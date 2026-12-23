//! Abrir la app al iniciar sesión en Windows, con la clave `Run` del usuario (no pide permisos de administrador).

use std::path::Path;

use windows_registry::{CURRENT_USER, Key, Result};

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
/// Aquí anota Windows lo que el usuario apaga en el Administrador de tareas o en Configuración, sin tocar `Run`.
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

pub fn is_enabled(name: &str) -> bool {
    let value = |path: &str| CURRENT_USER.open(path).and_then(|k| k.get_value(name));
    // El primer byte es impar cuando está apagado.
    let blocked = value(APPROVED).is_ok_and(|v| v.first().is_some_and(|b| b & 1 == 1));
    value(RUN).is_ok() && !blocked
}

pub fn enable(name: &str, exe: &Path) -> Result<()> {
    remove(&CURRENT_USER.create(APPROVED)?, name)?;
    CURRENT_USER.create(RUN)?.set_string(name, format!("\"{}\"", exe.display()))
}

pub fn disable(name: &str) -> Result<()> {
    remove(&CURRENT_USER.create(RUN)?, name)
}

fn remove(key: &Key, name: &str) -> Result<()> {
    if key.get_type(name).is_ok() { key.remove_value(name) } else { Ok(()) }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Usa el registro de verdad, con un nombre propio que borra antes de comprobar nada.
    #[test]
    fn se_enciende_se_apaga_y_respeta_el_administrador_de_tareas() {
        let name = "SL2.0-test";
        let approved = CURRENT_USER.create(APPROVED).unwrap();

        let on = enable(name, Path::new(r"C:\Mis juegos\sl2.exe")).map(|_| is_enabled(name));
        let command = CURRENT_USER.open(RUN).and_then(|k| k.get_string(name));
        let blocked = approved.set_value(name, &[3u8; 12].into()).map(|_| is_enabled(name));
        let again = enable(name, Path::new("sl2.exe")).map(|_| is_enabled(name));
        let off = disable(name).map(|_| is_enabled(name));
        let off_twice = disable(name);
        let _ = remove(&approved, name);

        assert_eq!(on, Ok(true));
        assert_eq!(command.unwrap(), r#""C:\Mis juegos\sl2.exe""#);
        assert_eq!(blocked, Ok(false));
        assert_eq!(again, Ok(true));
        assert_eq!(off, Ok(false));
        assert_eq!(off_twice, Ok(()));
    }
}
