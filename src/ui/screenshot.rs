use std::{io, thread};

use gpui::{App, AsyncApp};
use tokio::sync::mpsc;

use super::window;

pub fn listen(cx: &App) {
    let (sender, mut paths) = mpsc::unbounded_channel::<String>();
    thread::spawn(move || {
        for path in io::stdin().lines().map_while(Result::ok) {
            let _ = sender.send(path);
        }
    });
    cx.spawn(async move |cx: &mut AsyncApp| {
        while let Some(path) = paths.recv().await {
            println!("{}", save(&path, cx).unwrap_or_else(|error| error));
        }
    })
    .detach();
}

fn save(path: &str, cx: &mut AsyncApp) -> Result<String, String> {
    let window = cx.update(|cx| window::handle(cx)).ok_or("closed")?;
    let image = window
        .update(cx, |_, window, _| window.render_to_image())
        .and_then(|image| image)
        .map_err(|error| error.to_string())?;
    image.save(path).map_err(|error| error.to_string())?;
    Ok("saved".into())
}
