"use client";

// What an overlay changes, and what it doesn't: a button turns a pretend one on, and the page
// beside it looks better while the code under it stays as it was. The two pages are pictures
// (public/demo/), since the pale text in them fails on purpose: as real text it would be a
// contrast failure of the site's own. Both are in the page, one hidden, so nothing loads or moves
// on the press. Without JavaScript the page shows as it is, and the button isn't shown.
import { useState } from "react";
import { Button } from "./ui/Button";

const CODE = `h2, p { color: #999999; }

<img src="menu.jpg">
<h2>Summer menu</h2>
<p>Served from noon, every day</p>
<div onclick="next()"><svg/></div>`;

const OFF = "Pale text, an image with no description, and an arrow the keyboard can’t reach.";
const ON = "Easier to see, in this browser only. Every problem is still in the code.";

export function OverlayDemo() {
  const [on, setOn] = useState(false);
  return (
    <section className="band band-deep" aria-labelledby="overlay-demo-heading">
      <div className="container">
        <h2 id="overlay-demo-heading" className="demo-heading">
          Turn the overlay on, and watch what doesn&rsquo;t change
        </h2>
        <p className="overlay-switch">
          <Button size="large" className="wide-on-phone" onClick={() => setOn((was) => !was)}>
            {on ? "Turn the overlay off" : "Turn the overlay on"}
          </Button>
        </p>
        <div className="overlay-columns">
          <div className="overlay-column">
            <h3>What this browser shows</h3>
            <div className="overlay-page">
              <img
                src="/demo/overlay-off.svg"
                width={560}
                height={220}
                hidden={on}
                alt="A small restaurant page: pale grey text, a picture, and a button with only an arrow on it."
              />
              <img
                src="/demo/overlay-on.svg"
                width={560}
                height={220}
                hidden={!on}
                alt="The same page with the overlay on: the text is large and dark, and the overlay’s own button sits in the corner."
              />
            </div>
          </div>
          <div className="overlay-column">
            <h3>Your site&rsquo;s code</h3>
            <pre className="overlay-code">{CODE}</pre>
          </div>
        </div>
        <p role="status" className="overlay-said">
          {on ? ON : OFF}
        </p>
      </div>
    </section>
  );
}
