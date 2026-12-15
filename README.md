# Cube Coach

Learn to solve the Rubik's cube, one small step at a time. Cube Coach is a free web page for
complete beginners: a 3D cube you turn with your finger or mouse, lessons that show every move, and
help for the cube you are holding right now.

**[Open Cube Coach](https://jwillmer.github.io/cube-coach/)** — no account, nothing to install.

![A lesson on the left as a 3D cube, on the right the step it explains, its moves and the player](docs/media/lesson.png)

## What you can do

- **Learn from zero.** A course in seven stages takes you from scrambled to solved with the same
  few move sequences, explained in plain words. Try each step yourself; the page checks it.
- **Get help with your own cube.** Copy the cube in your hand and see its next step, or pick what
  looks wrong and get the matching pattern.
- **See through the cube.** Fade everything except the pieces that matter and watch where they go.
- **Use your cube's colours.** Any colours and colour names, for cubes that aren't white and yellow.
- **Use it anywhere.** On phones and computers, installable, offline, with a keyboard, in English,
  German and Swedish.
- **Connect your own AI (optional).** Show Claude a photo of your cube and it puts a checked,
  step-by-step solution on your page. This needs [your own copy with the server](docs/self-hosting.md).

<p>
  <img src="docs/media/phone.png" width="270" alt="On a phone: the cube with the step's moves and play buttons below it">
  <img src="docs/media/see-through.png" width="270" alt="See-through view: only the corner being moved is solid">
</p>

**Privacy:** your cube, patterns and settings stay in your browser. The app has no tracking, no
cookies and no accounts. (GitHub, which hosts the page, sees visits like any web host.)

## Run it yourself

You need [Node.js](https://nodejs.org) 22.12 or newer.

```sh
git clone https://github.com/jwillmer/cube-coach.git
cd cube-coach
npm install
npm run build
npm start
```

Open <http://localhost:8134>. This runs the page and the AI connection. To work on the code with
live reload, or to run the tests (`npm test`), see [Development](docs/development.md).

## Documentation

| Read this | To |
|---|---|
| [User guide](docs/user-guide.md) | find your way around the app |
| [The method](docs/method.md) | see the seven stages and six move sequences it teaches |
| [Connect your AI](docs/connect-your-ai.md) | let Claude or another AI help with your cube |
| [Self-hosting](docs/self-hosting.md) | put your own copy online |
| [Architecture](docs/architecture.md) | understand how it is built |
| [Development](docs/development.md) | change the code, add a pattern or a language |
| [Glossary](docs/glossary.md) | look up a word |

## Licence and credits

[MIT](LICENSE). The page is built on [three.js](https://threejs.org),
[React Three Fiber](https://github.com/pmndrs/react-three-fiber) and
[cubing.js](https://github.com/cubing/cubing.js). The solver's stage-by-stage structure was inspired
by [rubik-learning-app](https://github.com/danimall/rubik-learning-app), the cube check by
[min2phase.js](https://github.com/cs0x7f/min2phase.js), and the two-handed keyboard layout by
[csTimer](https://github.com/cs0x7f/cstimer). The bundled fonts, Atkinson Hyperlegible Next and
Fredoka, use the SIL Open Font License.

Rubik's is a trademark of its owner. This is an independent hobby project with no connection to it.
