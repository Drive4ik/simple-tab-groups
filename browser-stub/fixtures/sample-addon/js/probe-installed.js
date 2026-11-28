// a module that subscribes to runtime.onInstalled at its top level, after a module it imports
import '/js/page.js';

browser.runtime.onInstalled.addListener(details => (self.heard ??= []).push(details));
