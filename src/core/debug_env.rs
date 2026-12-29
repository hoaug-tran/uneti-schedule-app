pub fn var(name: &str) -> Option<String> {
    cfg!(debug_assertions)
        .then(|| std::env::var(name).ok())
        .flatten()
}

pub fn is_unattended() -> bool {
    var("UNETI_UNATTENDED").is_some()
}
