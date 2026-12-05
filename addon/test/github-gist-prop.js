// A prop of the tests that run a cloud sync, not a test: GitHub with one private gist of one file, kept in the memory
// of the test. It answers what addon/src/js/sync/cloud/githubgist.js asks: the list of the gists, the gist, its
// commits, the creation of the gist and its edit. A request with another token is refused the way GitHub refuses a
// wrong token.

export function serveGithubGist(profile, {fileName, token}) {
    let content = null; // the text of the file; null while there is no gist
    let revision = 0; // every write of the file is a new commit and a new blob of the file
    let uploads = 0; // the writes of the file the add-on made

    function gist() {
        const contentSha = String(revision).padStart(40, '0');

        return {
            id: 'gist1',
            public: false,
            updated_at: new Date(profile.time).toISOString(),
            files: {[fileName]: {raw_url: `https://gist.githubusercontent.com/user/gist1/raw/${contentSha}/${fileName}`, content, truncated: false}},
            history: [{version: `commit${revision}`}],
        };
    }

    profile.network('https://api.github.com/', async request => {
        const {pathname} = new URL(request.url);

        if (request.headers.get('authorization') !== `Bearer ${token}`) {
            return Response.json({message: 'Bad credentials'}, {status: 401});
        }

        if (request.method === 'GET') {
            if (pathname === '/gists') {
                return Response.json(content === null ? [] : [gist()]);
            }

            if (pathname.endsWith('/commits')) {
                return Response.json([{version: `commit${revision}`}]);
            }

            return Response.json(gist());
        }

        // POST creates the gist, PATCH edits it
        const body = await request.json();

        content = body.files[fileName].content;
        revision++;
        uploads++;

        return Response.json(gist(), {status: request.method === 'POST' ? 201 : 200});
    });

    return {
        // the data of the file, as the last upload left it
        read() {
            return JSON.parse(content);
        },
        // another device uploads its data
        write(data) {
            content = JSON.stringify(data);
            revision++;
        },
        // how many times the add-on has written the file; a write of another device does not count
        get uploads() {
            return uploads;
        },
    };
}
