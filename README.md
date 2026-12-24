<h1 align="center"><picture><source media="(prefers-color-scheme: dark)" srcset="docs/name-dark.svg"><img src="docs/name.svg" width="420" alt="Tired Pen"></picture></h1>

<p align="center">You type. A pen writes it by hand, gets tired, makes mistakes and crosses them out.</p>

<p align="center"><a href="https://aniikkvora.github.io/tired-pen/"><b>Try it in your browser</b></a></p>

<p align="center"><img src="docs/demo.webp" width="860" alt="A crumpled page is thrown away, a pen writes a new one and fixes its mistakes, then the light changes from morning to blinds to a desk lamp"></p>

Many text to handwriting tools use a font, so every "e" on the page is the same "e". People don't write like that. I wanted typed text to come out in my own handwriting, with the mistakes left in, so I made this.

## What it does

- **It never writes the same page twice.** Every letter is drawn again with a pen stroke, so no two are alike. Lines drift, and the writing gets messier towards the bottom of the page.
- **It gets things wrong.** It crosses words out, writes over a wrong letter, writes a word twice, and squeezes in the one it forgot. You choose how often, from never to a lot.
- **It can be your handwriting.** Write the letters on screen with a finger, pen or mouse, or take a photo of them on paper. If the photo is blurry, dark or tilted, it says so and asks for a better one.
- **It can join your letters**, if that's how you write. It lifts the pen after a g or a y, like most people do.
- **It looks like a photo of real paper.** Fold it, crumple it, spill coffee on it, burn it, or let the cat walk over it. Then drag the lamp around and watch the shadows move.
- **It saves** as a PDF or a picture, or you can print it.

<p align="center"><img src="docs/pages.webp" width="860" alt="The same shopping list four times: on folded homework paper in the morning, joined writing under window blinds, crumpled and coffee stained under a lamp, and on burnt brown paper by candlelight"></p>

## Add your own handwriting

Open the **Hand** tab and press **Add my letters**.

- **On screen:** write each small letter three times and the rest once. A phone or tablet works best.
- **From a photo:** write a to z in three rows on plain white paper with a dark pen, then take the photo from straight above. The page shows you exactly how.

You don't need all of them. Missing letters are borrowed until you add your own. Press **Save** to keep your handwriting in a file, so you can open it on another computer.

Your text and your letters stay in your browser. Nothing is sent anywhere.

## Run it yourself

There is nothing to install or build. You only need Python, which starts a small local server:

```sh
git clone https://github.com/aniikkvora/tired-pen.git
cd tired-pen
python3 serve.py
```

Then open http://localhost:8080. To run the tests you need Node: `node test.js`.

## How it works

It is plain JavaScript with no libraries.

| File | What is inside |
|---|---|
| `engine.js` | Turns text into pen strokes, mistakes included. Every word has its own random seed, so moving a slider doesn't reshuffle the whole page. |
| `sample.js` | The six built-in handwritings, stored as points. |
| `light.js` | The paper, the desk and the light, drawn with WebGL shaders. There are no photos in here. |
| `photo.js` | Finds the letters in a photo and turns them back into pen strokes. |
| `pdf.js` | A very small PDF writer. |
| `app.js` | The page itself. |

## Good to know

- It writes Latin letters, accents, numbers and the usual signs. Other alphabets and emoji are left out, and it tells you which ones.
- Joining works between small letters only.
- Without WebGL you still get the writing, on flat paper.

## Help out

Found a bug, or have an idea? [Open an issue](https://github.com/aniikkvora/tired-pen/issues). New handwritings, papers and ways to ruin a page are all welcome.

If it made you smile, a star helps other people find it.

## Thanks

- [Open Peeps](https://www.openpeeps.com) by Pablo Stanley (CC0), which my portrait on the page is based on.
- [Andika](https://software.sil.org/andika/) by SIL, the typeface used on the page (SIL Open Font License, in `fonts/OFL.txt`).
- [text-to-handwriting](https://github.com/saurabhdaware/text-to-handwriting) and [handwritten.js](https://github.com/alias-rahil/handwritten.js), which were here first.

Made by [Anik Vora](https://www.linkedin.com/in/anikvora). [MIT license](LICENSE).
