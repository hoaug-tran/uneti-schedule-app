use std::borrow::Cow;

use gpui::{AssetSource, SharedString};

pub const LOGO: &str = "uneti.png";

macro_rules! icons {
    ($($name:ident => $file:literal),+ $(,)?) => {
        #[derive(Debug, Clone, Copy, PartialEq, Eq)]
        pub enum Icon {
            $($name),+
        }

        impl Icon {
            pub const fn path(self) -> &'static str {
                match self {
                    $(Self::$name => concat!("icons/", $file, ".svg")),+
                }
            }
        }

        fn find(path: &str) -> Option<&'static [u8]> {
            match path {
                LOGO => Some(include_bytes!("../../resources/uneti.png")),
                $(concat!("icons/", $file, ".svg") => {
                    Some(include_bytes!(concat!("../../resources/icons/", $file, ".svg")))
                })+
                _ => None,
            }
        }
    };
}

icons! {
    ArrowLeft => "arrow-left",
    ArrowRight => "arrow-right",
    ArrowUp => "arrow-up",
    Calculator => "calculator",
    CalendarCheck => "calendar-check-2",
    CalendarOff => "calendar-off",
    Check => "check",
    ChevronDown => "chevron-down",
    ChevronLeft => "chevron-left",
    ChevronRight => "chevron-right",
    CircleAlert => "circle-alert",
    Clock => "clock",
    Copy => "copy",
    Download => "download",
    Globe => "globe",
    GraduationCap => "graduation-cap",
    History => "history",
    MessageCircle => "message-circle",
    Minus => "minus",
    Monitor => "monitor",
    Moon => "moon",
    Pencil => "pencil",
    Settings => "settings-2",
    ShieldCheck => "shield-check",
    Sparkles => "sparkles",
    Square => "square",
    SquarePen => "square-pen",
    Sun => "sun",
    Trash => "trash-2",
    Triangle => "triangle",
    TrendingDown => "trending-down",
    TrendingUp => "trending-up",
}

pub struct Assets;

impl AssetSource for Assets {
    fn load(&self, path: &str) -> gpui::Result<Option<Cow<'static, [u8]>>> {
        Ok(find(path).map(Cow::Borrowed))
    }

    fn list(&self, _: &str) -> gpui::Result<Vec<SharedString>> {
        Ok(Vec::new())
    }
}
