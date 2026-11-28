import {Test} from './test.js';

export const SPECS = ['notifications.onShown', 'notifications.onClicked', 'notifications.onClosed'];

// the icon a notification of a test carries, a path from the root of the add-on the way notification.js of STG names its own
export const ICON = 'notification-icon.svg';

export class NotificationsTest extends Test {
    constructor(options) {
        super(options);
        this.shown = new Set(); // the ids notifications.onShown came for
    }

    // a notification event counts against the quiet window, the way tab events do in TabsTest
    onEvent(spec, args, updatedKeys) {
        this.bump();

        if (spec === 'notifications.onShown') {
            this.shown.add(args[0]);
        }

        super.onEvent(spec, args, updatedKeys);
    }

    // every argument of the event as it came: an argument that is not there is not printed
    eventFormatters() {
        return {
            'notifications.': args => args.map(arg => JSON.stringify(arg)).join(', '),
        };
    }

    // there is no state table for notifications: the action goes into the event log as its own line,
    // so the events, the calls and the readings that follow are read under the action that caused them;
    // the line is written ahead of the action, so sequence() starts after it
    act(text) {
        this.record('action', text, 0);
        super.act(text);
    }

    // a call as a line of the log, with what it gave: the value it resolved with, a refusal thrown at
    // the call, or a rejection. {text} is that line, {value} what the call resolved with
    async call(label, run) {
        const outcome = {text: null, value: undefined};
        let promise = null;

        try {
            promise = run();
        } catch (error) {
            outcome.text = `threw: ${error.message}`;
        }

        if (promise) {
            try {
                outcome.value = await promise;
                outcome.text = `resolved ${outcome.value === undefined ? 'undefined' : JSON.stringify(outcome.value)}`;
            } catch (error) {
                outcome.text = `rejected: ${error.message}`;
            }
        }

        this.record(label, outcome.text);

        return outcome;
    }

    // the ids notifications.getAll() lists at this moment, as a line of the log
    async listed(moment) {
        const ids = Object.keys(await browser.notifications.getAll());

        this.record('getAll()', `${moment}: ${ids.length ? ids.join(', ') : 'nothing'}`);

        return ids;
    }

    // every notification the browser lists is cleared: the harness shows no others; the ids that were there
    async clearListed() {
        const ids = Object.keys(await browser.notifications.getAll().catch(() => ({})));

        for (const id of ids) {
            await browser.notifications.clear(id).catch(() => {});
        }

        return ids;
    }

    async close() {
        await this.clearListed();
    }
}
