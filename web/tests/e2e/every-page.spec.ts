// Every page from end to end with the keyboard, and the HTML under it (tests/sound.ts). The hosted
// scan's pages are in every-page-scan.spec.ts.
import { PAGES } from "../pages";
import { testEveryPage } from "../sound";

testEveryPage(PAGES);
