// a module that needs its page while it loads: another module by its address from the root, a file of the add-on
// through fetch, localStorage

import {NAME} from '/js/page.js';

export const ICON = await fetch('/icons/icon.svg').then(response => response.text());

localStorage.setItem('startup/page', NAME);
