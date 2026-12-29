use std::ops::Range;

use gpui::SharedString;

use crate::core::js::regex;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mark {
    Strong,
    Emphasis,
    Code,
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Rich {
    pub text: SharedString,
    pub marks: Vec<(Range<usize>, Mark)>,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Item {
    pub number: Option<SharedString>,
    pub content: Rich,
}

#[derive(Debug, Clone, PartialEq)]
pub enum Block {
    Paragraph(Rich),
    Heading(Rich),
    List(Vec<Item>),
}

fn with_math_signs(text: &str) -> String {
    text.replace(">=", "≥").replace("<=", "≤")
}

pub fn parse(text: &str) -> Vec<Block> {
    let mut blocks = Vec::new();
    let mut paragraph: Vec<&str> = Vec::new();
    let mut is_after_gap = true;
    for line in text.lines() {
        let trimmed = line.trim();
        let block = heading(trimmed).or_else(|| list_item(trimmed));
        if trimmed.is_empty() || block.is_some() {
            finish(&mut paragraph, &mut blocks);
        }
        match (block, blocks.last_mut()) {
            (Some(Block::List(item)), Some(Block::List(items)))
                if !is_after_gap && items[0].number.is_some() == item[0].number.is_some() =>
            {
                items.extend(item);
            }
            (Some(block), _) => blocks.push(block),
            (None, _) if !trimmed.is_empty() => paragraph.push(line),
            _ => {}
        }
        is_after_gap = trimmed.is_empty();
    }
    finish(&mut paragraph, &mut blocks);
    blocks
}

fn finish(paragraph: &mut Vec<&str>, blocks: &mut Vec<Block>) {
    if !paragraph.is_empty() {
        blocks.push(Block::Paragraph(inline(&paragraph.join("\n"))));
        paragraph.clear();
    }
}

fn heading(line: &str) -> Option<Block> {
    let found = regex!(r"^#{1,4}\s+(.+)$").find(line)?;
    Some(Block::Heading(inline(&line[found.group(1)?])))
}

fn list_item(line: &str) -> Option<Block> {
    let found = regex!(r"^(?:[-*]|(\d+)[.)])\s+(.+)$").find(line)?;
    Some(Block::List(vec![Item {
        number: found.group(1).map(|range| line[range].to_owned().into()),
        content: inline(&line[found.group(2)?]),
    }]))
}

fn inline(source: &str) -> Rich {
    let tokens = regex!(r"\*\*([^*\n]+?)\*\*|`([^`\n]+?)`|\*([^*\s\n](?:[^*\n]*?[^*\s\n])?)\*");
    let mut text = String::new();
    let mut marks = Vec::new();
    let mut end = 0;
    for token in tokens.find_iter(source) {
        text.push_str(&with_math_signs(&source[end..token.start()]));
        end = token.end();
        let marked = [Mark::Strong, Mark::Code, Mark::Emphasis]
            .into_iter()
            .enumerate()
            .find_map(|(index, mark)| Some((mark, token.group(index + 1)?)));
        if let Some((mark, range)) = marked {
            let start = text.len();
            match mark {
                Mark::Code => text.push_str(&source[range]),
                _ => text.push_str(&with_math_signs(&source[range])),
            }
            marks.push((start..text.len(), mark));
        }
    }
    text.push_str(&with_math_signs(&source[end..]));
    Rich {
        text: text.into(),
        marks,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn plain(text: &str) -> Rich {
        Rich {
            text: text.to_owned().into(),
            marks: Vec::new(),
        }
    }

    fn item(number: Option<&'static str>, text: &str) -> Item {
        Item {
            number: number.map(Into::into),
            content: plain(text),
        }
    }

    #[test]
    fn splits_answers_into_blocks() {
        let text = "## Môn chưa đạt\r\nDòng 1\nDòng 2\n- A\n* B\n1. C\n2) D\n\n- E\n\nHết";
        assert_eq!(
            parse(text),
            [
                Block::Heading(plain("Môn chưa đạt")),
                Block::Paragraph(plain("Dòng 1\nDòng 2")),
                Block::List(vec![item(None, "A"), item(None, "B")]),
                Block::List(vec![item(Some("1"), "C"), item(Some("2"), "D")]),
                Block::List(vec![item(None, "E")]),
                Block::Paragraph(plain("Hết")),
            ]
        );
        assert_eq!(parse(" \n "), []);
    }

    #[test]
    fn marks_text_without_the_signs() {
        let rich = inline("Cần **điểm >= 8** ở `a>=b`, *thử lại* 2 * 3 * 4");
        assert_eq!(rich.text, "Cần điểm ≥ 8 ở a>=b, thử lại 2 * 3 * 4");
        let marked: Vec<_> = rich
            .marks
            .iter()
            .map(|(range, mark)| (&rich.text[range.clone()], *mark))
            .collect();
        assert_eq!(
            marked,
            [
                ("điểm ≥ 8", Mark::Strong),
                ("a>=b", Mark::Code),
                ("thử lại", Mark::Emphasis),
            ]
        );
    }

    #[test]
    fn leaves_links_images_and_html_as_text() {
        for text in [
            "[a](https://b.c)",
            "![x](https://b.c/x.png)",
            "<b>x</b>",
            "**",
        ] {
            assert_eq!(parse(text), [Block::Paragraph(plain(text))]);
        }
    }
}
