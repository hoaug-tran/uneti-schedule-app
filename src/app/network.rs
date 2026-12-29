use windows::Networking::Connectivity::{
    NetworkConnectivityLevel, NetworkInformation, NetworkStatusChangedEventHandler,
};

use crate::core::logger;

pub fn is_online() -> bool {
    NetworkInformation::GetInternetConnectionProfile()
        .and_then(|profile| profile.GetNetworkConnectivityLevel())
        .is_ok_and(|level| level != NetworkConnectivityLevel::None)
}

pub fn on_change(action: impl Fn(bool) + Send + 'static) {
    let handler = NetworkStatusChangedEventHandler::new(move |_| {
        action(is_online());
        Ok(())
    });
    if let Err(error) = NetworkInformation::NetworkStatusChanged(&handler) {
        logger::warn(format!("[network] changes are not watched: {error}"));
    }
}
