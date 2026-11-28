// the permissions the page asks for: ?permissions=a,b, bookmarks without it
const names = new URL(location.href).searchParams.get('permissions')?.split(',') ?? ['bookmarks'];
const permissions = {permissions: names};
const label = `${names.join(' and ')} permission${names.length > 1 ? 's' : ''}`;

const status = document.getElementById('status');
const button = document.getElementById('grant');

button.textContent = `Grant ${label}`;

async function refresh() {
    const has = await browser.permissions.contains(permissions);
    status.textContent = has ? `${label}: granted` : `${label}: not granted`;
}

button.addEventListener('click', async () => {
    const granted = await browser.permissions.request(permissions);
    status.textContent = granted
        ? 'granted — go back to the console'
        : 'declined — click again and allow, or answer the question with what happened';
});

refresh();
