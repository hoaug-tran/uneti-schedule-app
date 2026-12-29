use windows::{
    Data::Xml::Dom::XmlDocument,
    Foundation::TypedEventHandler,
    UI::Notifications::{ToastNotification, ToastNotificationManager},
    core::{HSTRING, h},
};

use super::APP_ID;
use crate::core::error::Result;

const TEMPLATE: &str =
    r#"<toast><visual><binding template="ToastGeneric"><text/><text/></binding></visual></toast>"#;

pub fn show(title: &str, body: &str, on_click: impl Fn() + Send + 'static) -> Result<()> {
    let toast = ToastNotification::CreateToastNotification(&document(title, body)?)?;
    toast.Activated(&TypedEventHandler::new(move |_, _| {
        on_click();
        Ok(())
    }))?;
    ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(APP_ID))?.Show(&toast)?;
    Ok(())
}

fn document(title: &str, body: &str) -> Result<XmlDocument> {
    let document = XmlDocument::new()?;
    document.LoadXml(&HSTRING::from(TEMPLATE))?;
    let texts = document.GetElementsByTagName(h!("text"))?;
    for (index, text) in (0..).zip([title, body]) {
        texts.Item(index)?.SetInnerText(&HSTRING::from(text))?;
    }
    Ok(document)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn course_names_cannot_change_the_document() {
        let xml = document("Kinh tế & <b>Luật</b>", "7:00").unwrap();
        let xml = xml.GetXml().unwrap().to_string();
        assert!(xml.contains("<text>Kinh tế &amp; &lt;b&gt;Luật&lt;/b&gt;</text>"));
        assert!(xml.contains("<text>7:00</text>"));
    }
}
