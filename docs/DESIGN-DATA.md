# The data of the add-on — every key of its format, in every place

What the data of the add-on is and where it lies, what its version says, how a new install gets
its data, how data of an older format is brought to the format of the add-on, when the start
refuses the data, what a restore of a backup writes, where data that enters the add-on is
checked, and in which order its keys stand when it leaves the add-on. The code is
`addon/src/js/migration.js`
(the version, the data of a new install, the start, the run of the migration),
`migrations-main.js` (the entries of the migration), `constants.js` (the keys of the data, the
values of a new install and the keys of a new group), `storage.js` (the reads), `addon-data.js`
(the data as one object and the order of its keys), `sync/cloud/cloud.js` (the data of the gist),
`groups.js` (the default group under foreign data) and `restoreBackup` and `createBackup` of
`background.js`. What all of it promises, scenario by
scenario, is the spec `addon-data`, and for the gist the spec `cloud-sync`; the settings
themselves are `DESIGN-SETTINGS.md`, the browser facts are `BEHAVIOR-LIFECYCLE.md` §3 and
`BEHAVIOR-STORAGE.md` §5, §9, §10.

## 1. The data and the places it lies in

The data of the add-on is `version`, `groups` and every setting, as one whole. The list of its
keys is `DATA_KEYS`. It lies in three places, and a place may carry more than the data:

- **The storage of the add-on**, `storage.local`. Next to the data it holds keys that are not
  data: `tabsToRestore`, the tabs of closed windows that wait to be restored, and the token and
  the file name of the gist, when the user keeps them there (`DESIGN-SETTINGS.md` §7).
- **The cloud**, the file of a gist. It holds the data without the local-only settings,
  `LOCAL_ONLY_OPTION_KEYS`: the settings of the auto backup and of the sync itself — when and where a
  backup is saved, with the folders of the user in its path, when the sync runs and where its own
  options lie. Each device keeps them its own: they neither go to the cloud nor come from it. The
  keys of the data in the cloud are `CLOUD_DATA_KEYS`. It carries `containers` as well: the
  containers the groups, their tabs and the default group use, an empty object when they use
  none. The two together are what a gist holds, `CLOUD_KEYS`.
- **A backup file.** It carries `pinnedTabs`, the pinned tabs of the browser, and `containers` as
  well: here the containers of the pinned tabs are described too (`DESIGN-GROUPS.md` §8).

The storage keeps the groups without the tabs of the groups that are not archived: those tabs
live in the browser. The cloud and a backup carry every group with its tabs; the cloud holds a
group that is local to some device as a stub without tabs (`DESIGN-CLOUD-UPLOAD.md` §1). Both get
the data as one object from `AddonData.load`, marked with the version of the add-on
(`DESIGN-SETTINGS.md` §6).

One rule holds in all three places: **data of a format holds every key of that format**, in the
cloud every key but the local-only settings. What happens to a key of the data, and who does
it:

- it is created together with the data — by a new install (§3) and by a restore that clears the
  data first (§6);
- in the storage it is added to data that exists by an entry of the migration alone, and in any
  place only an entry renames, reshapes or retires it (§4). A backup file and a gist of an older
  format are given no key by an entry: the file is laid over whole data (§6), the gist takes the
  key from the local data at the sync (below);
- it is read by whoever needs its value, a setting through the settings module
  (`DESIGN-SETTINGS.md` §1).

So the code finds every key it expects, and the start makes sure of it (§5).

**The data of the gist** goes the same way at every sync (`DESIGN-CLOUD-UPLOAD.md` §7). The stubs
wait aside while the data is brought to the shape of the add-on: they are no groups, and an entry
gets the groups with tabs alone. The migration (§4) converts what the gist holds and gives it no
key. Then the keys of its format must be there: in a gist of the format of the add-on every key of
`CLOUD_KEYS`, in a gist of an older format `version`, the groups, the default group and
`containers`. A
gist that lacks one was edited by hand: the sync stops on it without writing anything, and no
default fills the absent key in. A setting is not asked of a gist of an older format: its format
may not have known it. A key that is not of the cloud waits aside until the merge is over (below).
The stubs go back in their places, and the merge goes subject by subject:
the settings, then the default group, then the groups. Each takes from the local data what the
format of an older gist did not know (§4), before it compares. A gist that was migrated is uploaded by
that same sync. So the cloud is read, migrated and saved as the storage is at the start.

**The local-only settings never get into the gist.** The first gist is made of the keys of
`CLOUD_DATA_KEYS` and of `containers`, an entry gives the gist no key, and the merge walks the
settings of the cloud alone. So the sync has nothing to take out of the gist. A local-only
setting somebody wrote into the gist by hand is not read and stays there, and so does any other
key the cloud does not have: once the keys of the format are checked, such keys wait aside, the
merge and the code it calls hold the keys of `CLOUD_KEYS` alone, and the
keys go back as they were before an upload (`DESIGN-CLOUD-UPLOAD.md` §7). A setting that becomes
local-only at a later major is retired from the data of the gist by the entry of that major,
which sees that the place is the cloud.

**A read gives what the place holds.** No default is put in place of a key that is absent: not by
`Storage.get`, which passes the keys to the browser as they are and gives a key the storage has not
no value at all (`BEHAVIOR-STORAGE.md` §9), and not by the mirror of the settings. A caller may give
a default of its own for a key that is not data — the tabs to restore, the token and the file name
of the gist —, and `Storage.get` throws on a default for a key of the data. A key is asked for by
its name, never by a default of `undefined`: the areas answer such a default each its own way
(`BEHAVIOR-STORAGE.md` §10). A key of the data can be absent only before the start has prepared the
data (§3, §4); the content script of a page, which reads the hotkeys by their name, repeats the read
until they are there.

## 2. The version and the format

`version` is the mark of the data: the version of the add-on that wrote it, whole, as `6.0`. The
format of the data is the major number of that version alone: `5.5` and `5.6.9` are one format,
`6.0` is another. Data of one format has one set of keys.

The mark is put by `migration.js` alone: on the data of a new install, on the result of a
migration and, through its `stampVersion`, on the object a backup and a sync start from and on a
write of the area of Firefox Sync (§7). It never travels apart from its data: the two are written
in one write.

A version of data is compared with the version of the add-on by `version-utils.js`. The module
imports nothing, so any module may ask it whether data is newer than the add-on and whether it is
of the format of the add-on.

- **A storage with data and without `version`** is what a new install of the versions 5.2 to
  5.3.1 left. The start gives it the mark of the oldest format, once (§4). Nowhere else data
  without `version` is data of the add-on: the migration refuses it (§4).
- **Data newer than the add-on**, of a major above its own, is not touched. The start stops and
  asks the user to update the add-on. `Settings.save` refuses (`DESIGN-SETTINGS.md` §4). A sync
  fails with the same request (`DESIGN-CLOUD-UPLOAD.md` §7), and the import of a backup tells it
  on the options page. Such data is known by its `version` alone, whatever else it holds (§4).

## 3. A new install

The storage lives through a restart of the browser, a disable and an update of the add-on, and is
wiped by its uninstall (`BEHAVIOR-LIFECYCLE.md` §3): an empty storage is a new install, or an
add-on whose data the user has just cleared. The start makes the data of a new install
(`createFreshData`): the version of the add-on, no groups, and every setting at its default,
`DEFAULT_OPTIONS`. It writes that data whole, in one write, and goes on once that write is heard
(§4).

The defaults are the values a new install starts with. A change of one of them in the code
changes the installs to come and nobody else: an install that exists has the value in its
storage, and only an entry of the migration changes it there.

Three of them depend on where the add-on is installed, and stay what they were at that moment.
The title of the temporary container is in the language of the browser. The two hotkeys are
written for the keyboard of the system, of a Mac or not. The place of the options of the sync is
Firefox Sync in a browser that has it, the storage of the add-on in any other.

## 4. The migration

**At the start.** The start reads the whole storage (`initLocalData`). When it is not empty:

1. data without `version` gets the mark of the oldest format (below);
2. data newer than the add-on stops the start, untouched (§2);
3. the entries of the migration that lead to a major above the major of the data run, in their
   order, over what the storage holds as it is: no value is put under the data before an entry
   sees it;
4. the data is checked for the keys of its format (§5);
5. when an entry ran, the result is marked with the version of the add-on and written in one
   write, the data and its mark together. Only after that write the keys the storage held and
   the migrated data holds no more leave the storage: a crash before the write leaves them in
   place for the run that repeats.

Data of the format of the add-on runs no entry and is not written: its `version` stays the one it
was written with. It is checked like any other (§5).

**A storage without the mark.** The first question of the start to the storage is whether it
holds `version`. A storage without it is met twice in the life of an install, each time once: an
empty one is a new install (§3), and one with data is the storage of a new install of the
versions 5.2 to 5.3.1. Up to 5.1 the first start wrote the whole data with the mark. From 5.2 the
default of `version` was the version of the add-on itself, so the start took a storage without
the mark for data of its own version and wrote nothing: the mark came only with the first write
of the whole data, a migration at an update from a version that had written the mark, or a
restore that cleared the data. Every version wrote the mark together with the whole data alone,
so such a storage holds only the keys that were saved one by one, and no list of groups until the
user made a group.

The start gives such a storage `version` `"0"`, below every entry, and nothing else: the entry
`"6"` judges by the shape of the data and gives it every key it lacks, the list of groups too.
Once the result is written, the mark lies in the storage with the data, and no later start comes
this way; a start that died before the write repeats it. The event of an update of the add-on
cannot do this instead: an add-on that was updated while it was disabled never gets the event, and
the event is not bound to come before the first read of the storage (`BEHAVIOR-LIFECYCLE.md` §1,
§2).

**The start goes on once its write is heard.** The settings module of the background has read the
storage while the modules loaded, before the start prepared the data, and learns of the write of
the start by its event, which comes a moment after the write has resolved
(`BEHAVIOR-STORAGE.md` §5). So `initLocalData` subscribes to the change of `version` before it
writes the data of a new install or the result of a migration — the write always changes that
key — waits for the event after the write, and only then answers. By then the settings module holds
what was written and has told its subscribers, and the start reads the settings right
(`DESIGN-SETTINGS.md` §4).

**The entries run one after another over one data.** What a migration is:

- there is the data, and the place it lies in;
- the entries that lead to a major above the major of the data run in their order, and the
  function of each gets what the previous one left;
- right after the function of an entry the keys of its `remove` leave the data, so the next entry
  gets the data without them;
- only the function of an entry adds and changes keys: what that takes differs with every
  version. `remove` is a plain list, for convenience, and holds no logic;
- an entry that was published never changes.

The last point binds the loop around the entries too: whatever a published entry leans on must
stay as it is. So the loop does two things, calls the function and deletes its `remove`, and
decides nothing about the keys.

The function of an entry is called without `this`, so it cannot reach its own description. An
entry that added a key to its `remove` as it ran would change itself: the list lives as long as
the background does, and a later run in the same background would retire that key whatever the
data held.

`migrate` answers with the keys the data held before the first entry and holds no more after the
last one (`keysToRemove`): two snapshots of the keys of the data for the whole run. That covers
both ways a key leaves the data, by `remove` and by the function itself — the tabs of closed
windows, `tabsToRestore`, leave it only when none of them is left to bring back. A snapshot per
entry would be wrong: a key one entry retired and a later one brought in anew would be named, and
the start would wipe it from the storage after the write. Only the start reads the answer: a gist
is rewritten whole, and of a backup file only the keys of the settings are taken.

**The place of the data.** `migrate` runs the same entries over the storage at the start, over a
backup file — on the options page, before the restore dialog shows it — and over the data of the
gist at every sync. The caller names the place, one of `DATA_PLACE`; a call without a place of
that list throws. The entries get the place too. In a file and in the cloud an entry changes the
data alone. At the start it also brings this instance of the add-on in line with the data: the
values the browser keeps with the tabs and the windows, the keys of `localStorage`, the tabs older
versions kept in the data alone. An entry that needs a local-only setting sees that the data is
of the cloud, which holds none (§1), and no value is made up for it.

**Foreign data of an older format is given no key.** An entry does two things of a different
kind. It converts what the data holds, a name or a shape: that depends on the data alone and is
the same in every place. And it gives a value to a key the data does not hold: that depends on
whose data it is. The storage is the add-on's own, and the value of the entry is the only one
there is. A backup file and the gist are foreign: the local data has values of its own, which an
entry does not see. So an entry gives a key to the storage alone, and foreign data of an older
format changes locally only what it held. What its format did not know stays as it is locally,
and the one who applies the data, with the local data at hand, answers for that:

- **A backup file** is laid over whole data (§6). A setting it lacks is not written, and with the
  clearing the data of a new install lies under the file. A restored group takes a key it lacks
  from the default group.
- **The gist** takes what it lacks from the local data at the sync, in the merge of each subject,
  before its values are compared and whatever is trusted: trust settles which of two values wins,
  and the gist has none. A setting comes from the storage. A key of a group comes from the local
  group with the same id, and for a group the local data has not, as a new local group gets it,
  with the local default group. Of the local default group the keys the format of the gist did
  not know stay (§6). That last one alone asks whether the gist was migrated: a key
  absent from the default group of a gist of the format of the add-on says "at its default". A
  setting and a key of a group are told by their absence: a gist of the format of the add-on
  without a setting stops the sync (§1). That same sync uploads a migrated gist with those values
  (§1). The default group itself is not taken this way: every format of the gist has that key,
  and a gist without it is damaged (§1).

The rule covers what is merged and restored by a key of its own: a setting, a key of a group, a
key of the default group. A new field inside a value — of an item of the hotkeys, of a tab — is a
new shape of that value, and an entry gives it in every place: nothing tells which item of one
list is which item of the other. Under trust in the cloud such a list of an older gist takes the
place of the local one whole.

What an entry does with a key:

| The key in the data | The storage | The cloud | A backup file of an older version |
| - | - | - | - |
| a setting under its name | the value stays | the value stays | the value stays |
| a setting under an older name | brought to the new name | brought to the new name | brought to the new name |
| a setting under no name | added with the value of the entry | not added: the sync takes it from the storage | not added |
| a retired setting | leaves the data after the function, the storage after the write | leaves the data after the function | leaves the data after the function |
| a key of a group under its name | the value stays | the value stays | the value stays |
| a key of a group under an older name | brought to the new name | brought to the new name | brought to the new name |
| a key of a group under no name | added with the value of the entry | not added: the sync takes it from the local group with the same id, or as a new local group gets it | not added: the restored group takes it from the local default group |
| a retired key of a group | leaves the group | leaves the group | leaves the group |

A setting older versions kept as a setting of all groups and later ones as a key of each group is
the same key under an older name: foreign data that holds the common setting gets the key of the
group. The id of a group does not depend on the place: a group of foreign data that lacks a key
the id is counted from is counted with the value the storage would have been given.

So an entry of a later major gets a file and a gist without the keys the earlier formats brought
in, and converts what is there without counting on a key the data may not hold.

**Data newer than the add-on is told first, by `version` alone.** `migrate` asks it of the data of
any place before it looks at anything else in the data (§2), and answers with the request to
update the add-on. The shape the next check asks for is the shape of the formats this add-on
knows, and a later major may keep its groups and tabs another way. A published version stays with
its checks for good: to a gist or a backup of a later major it must say "update the add-on", not
that the data is wrong — the user would take sound data for damaged. Data without `version` is not
newer and goes on to the check of the shape.

**Foreign data is checked before any entry runs.** A backup file and the cloud are foreign data:
when they are not newer than the add-on, they must have `version` and a list of groups, each group
with a list of its tabs. Data without it runs no entry and is not changed, and `migrate` answers
with the error of its place, as it answers to data newer than the add-on: for a file that the
backup is wrong, for the cloud that the gist has incorrect data (`DESIGN-CLOUD-UPLOAD.md` §7).

The storage is never refused this way. It is the add-on's own data, and what the older versions
left in it is put right, not turned away: the mark by the start (above), every other key by the
entry `"6"`. The user gets a working add-on with the data they had.

**What an entry owes.** An entry of `migrations-main.js` is named by the major it leads to,
`"6"`, and runs when the major of the data is below it. The names are unique and ascending: the
module checks that when it loads.

- It converts what the data holds the same way in every place, and by whether the data holds the
  key. The place tells it one thing, whether the data is the storage: only there it gives a key
  the data lacks and brings the instance of the add-on in line with the data.
- To the data of the storage it adds every key its format has and the older data lacks, with a
  value it names itself; to a backup file and to the cloud it adds none (above). The storage gets
  a new key nowhere else. The value is written into the entry and not taken from the live values
  of a new install (§3): those move on with the versions, while the entry gives its own format
  for good.
- It retires a key by naming it in `remove`: the key leaves the data right after the function of
  the entry, and the storage after the write.
- It judges by the shape of the data, not by its version, and can run again over what it has
  changed already: the start repeats it when the browser dies before the write. What it moves at
  the start from the old keys of `localStorage` into the keys the add-on keeps there now survives
  a repeated run: the value moved by the first run is kept. One value does not: whether the popup
  shows the archived groups goes from `localStorage` into the data, which a start that died never
  wrote, and the repeated run finds the key gone and leaves the setting at the value of the
  entry.
- It serves all three places, and in each it gets the groups with tabs alone: the sync keeps the
  stubs of the gist aside while it runs (§1), and the options page drops them from a gist imported
  as a backup (§6).

A key appears in an entry alone, so a new key of the data means a new major, and a version that
migrates nothing is not a major.

**The entry `"6"`** is the epoch: it covers every state of the data before 6 by its shape. The
mark of such data is no reliable label: a storage could hold none (above), and a bug of the
versions up to 5.3 could leave it higher than the data was, never lower.

Its first step gives the data of the storage every key of the format 6 it lacks, from the list of
their 6.0 values kept in the entry, and at the end of its pass over a group it gives the group
the keys of a group it lacks the same way. `groups` is in the list too: a storage of an older
version may hold no list of groups (above), and the entry walks the groups. A value the user had
is kept and brought to the new form, as `theme` becomes `colorScheme`; a key the user never had
holds its 6.0 value. A backup file and the cloud get neither filling, and every other step of the
entry writes a key only when the data holds it or its older form: a backup of version 5 leaves
the entry with what it held, in the names of the format 6. No gist is older than the format 6,
the cloud came with it: for the cloud the entry only sets the rule the entries to come follow.
Before 5.1 the default group was kept by six settings of its own; data that holds one of them
holds the default group, and the entry builds `defaultGroupProps` of them.

Its `remove` names every key a version before 6 kept and the format 6 has not. The list was
checked against the defaults of every released version; that brought in the one key no version
had removed from the storage, `exportGroupToMainBookmarkFolder` of 3.3.8 to 5.0.2.

**The guards** are tests, in `addon/test/addon-data.test.js`:

- for the storage: data of an older format with nothing but groups must leave `migrate` with
  exactly the keys of the data of a new install, and the data of a new install must leave it as
  it was. An entry that forgot a key of its format fails there;
- for a backup file and for the cloud: data with nothing but `version` and `groups` must leave
  `migrate` with nothing else, and a group with nothing but its id, title and tabs too. An entry
  that gives foreign data a key, or falls over a key the data lacks, fails there;
- the samples (`addon/test/old-data-prop.js`): the whole data released versions kept, as a
  storage, as a backup file and as the cloud. As a storage a sample ends with exactly the keys of
  the data of a new install, and its group with exactly the keys of a group the add-on creates:
  the check of the start (§5) looks at the keys of the data alone, so an entry that forgot a key
  of a group is caught here. As a file a sample ends with every setting but those its version did
  not have, and as the cloud with what the file ends with.

When a major is published, its data of a new install and a backup it wrote join the samples, and
the guards of the next major start from them.

The majors to come have guards of their own, `addon/test/migration.test.js`. The add-on has one
entry and no gist older than its format, so what an entry of a next major must hold to is shown
on three entries of the test, put in place of the entries of the add-on: a key an entry brings
in, renames, reshapes or retires, and one that is retired and brought in anew. The start, the
restore and the sync run whole over data of every format before those entries, and a test
expects what the rule above gives, not what the code does.

## 5. Incomplete data stops the start

Before the start goes on with the data of the storage — after the migration, when one ran, and
before its write — it looks for the keys of `DATA_KEYS` the data lacks (`getMissingDataKeys`).
When there is one, the start stops: nothing is written, the error with the names of the absent
keys goes into the saved errors of the add-on, and the button of the add-on offers to reload it.

Such data is a mistake of the developer — an entry forgot a key (§4) — or data somebody damaged.
The add-on does not work on it and does not fill it in silently: a value nobody chose would
become a setting of the user.

So a test that starts the background gives it an empty storage or the whole data
(`addon/test/README.md`).

## 6. The restore of a backup

The options page takes a backup — a file the user picks, or the last one the host has written —,
both the same way: it hands the data to `migrate` as a backup file (§4). A file newer than the
add-on is refused there, and the page asks to update the add-on. A file without `version` or
without a list of groups with the tabs of each is refused too, and the page tells that the backup
is wrong; data of an older format is migrated, and holds after it only what it held, in the names
of the format of the add-on (§4). The restore dialog then hands the background
the part the user chose (§8): the groups, `pinnedTabs`, the settings, the hotkeys, and
`containers` whenever the file has them.

A picked file may be the file of a gist the user has downloaded. Its stubs, the groups local to
some device (`DESIGN-CLOUD-UPLOAD.md` §1), are no groups: the page drops them before the
migration, by the same `extractGroupStubs` the sync uses, and the dialog never shows them. It
holds no local-only settings either (§1): without the clearing they stay as they were, with it
they hold their values of a new install.

`restoreBackup` trusts the shape of what the dialog hands it (§8). It creates the containers and
the tabs in the browser, and of what it was handed it writes into the storage the groups and the
keys of the settings, and no other key, whatever the file holds. A container of the backup that got
another id here is renamed in the restored groups, in the default group and in the pinned tabs
alike (`DESIGN-GROUPS.md` §7). Before it starts, the background
stops hearing the storage, and at its end the add-on reloads (`DESIGN-SETTINGS.md` §2).

- **Without the clearing** it writes the groups — those of the add-on, then the restored ones —
  and the settings the backup has. The hotkeys of the backup join those of the add-on; of two
  hotkeys with one combination the one of the add-on stays. Every other key of the storage stays
  as it was, `version` too: the storage was whole and stays whole. So a setting the version of
  the backup did not have keeps the value the user has given it since.
- **With the clearing** the add-on first removes its data — the storage, the values the browser
  keeps with the tabs and the windows, `localStorage` — and then writes the data of a new install
  (§3) with the groups and the settings of the backup over it, in one write. `version` is a part
  of that data, so the next start finds data of the format of the add-on and migrates nothing. A
  setting the backup has not holds its value of a new install. So do the hotkeys: here the list
  of the backup takes the place of the list of a new install and is not joined with it.

A restored group is built from the default group of the add-on with the keys of the group of the
backup over it: a key that group lacks, as a group of an older version lacks the keys later ones
brought in, is the one of the default group. Without the clearing that is the local default
group; with it, the one the restore is about to write: of the backup, or of a new install.

The default group itself is a setting made of parts: it holds only the keys of a group the user
changed for new groups, so a key absent from it says either "at its default" or "the version of
the backup did not know it". The first is restored, the second is left as it is locally, and the
backup tells them apart: its groups are whole for their version and hold the same keys, so a key
the first restored group of the backup lacks is a key that version did not know. Without the
clearing the restore keeps, of the local default group, the keys that group lacks
(`Groups.getMissingDefaultGroupProps`), and lays the default group of the backup over them. One
group is looked at, not every one: data that has entered the add-on is trusted (§8). When the
user restores no group there is nothing to tell by, and every local key stays: the
default group of the backup is laid over the local one. With the clearing the default group
is the one of the backup, as any other setting. The sync does the same with the default group of
a gist of an older format, by the first group of the gist that is no stub (§4).

Whether the thumbnails are in use is told to the cache from what the restore is about to write,
ahead of the write: the restore itself reads and creates tabs by it (`DESIGN-PARAMS.md` §2).

A file of another add-on gives no settings, and the restore takes what there is. The completeness
is a promise of the storage, not of the file that is restored.

## 7. The area of Firefox Sync

`storage.sync` is not a place of the data. It keeps the token and the file name of the gist, when
the user chose to keep them there (`DESIGN-SETTINGS.md` §7).

The area has a `version` of its own all the same, put by the same `stampVersion`, and rules of
migration of its own, `migrations-sync.js`; the list is empty so far. `migrateSyncData` runs them
at every read of the area (`SyncStorage.get`), whatever its version says. The add-on takes it
that the browser brings the area together from the devices of the user key by key, which
`test-addon` has not measured: those devices may run different versions of the add-on, so a key
of an older format can come back at any moment. A rule therefore judges by the shape of the data
and can run any number of times, and what the rules changed is written back with the version of
the add-on.

`migrateSyncData` is built as `migrate` is (§4): each rule gets what the previous one left and is
called without `this`, the keys the area loses are those it held before the rules and holds no
more after them, the result of a migration is marked with the version of the add-on, and a test
gives it rules of its own. One thing differs, for a reason. `migrate` picks the entries by the
version of the data, so "migrated" there is "an entry ran". The rules of the area all run at
every read, so "migrated" here is "the rules changed the data", told by comparing the data before
and after them: otherwise every read would write the area back.

The version of the area guards one thing, an add-on older than the data: an area of a major above
the add-on's is neither read nor written.

## 8. Where data enters the add-on

Data that comes from outside the running add-on is checked where it enters, and from there on the
modules trust its shape and do not check it again: a check repeated along the way tells nothing
new and hides which place answers for the shape. There are four entries:

- **The storage at the start**, `initLocalData`: a storage without the mark is put right, the
  migration takes the data as the data of the storage, and the completeness is checked (§4, §5).
  From there on the data is whole: every key of `DATA_KEYS`.
- **The gist**, `syncData` of the sync: the stubs wait aside, the migration takes the data as the
  data of the cloud, the keys of the format of the gist are checked, and the keys that are not of
  the cloud wait aside (§1). From there on the data holds the keys of the cloud alone, a gist
  of the format of the add-on is whole, and a gist of an older format lacks only what its format
  did not know, which the merge takes from the local data (§4). Its `groups` are groups with tabs and
  stubs. A stub is a lawful record of the cloud, so the merge reads the tabs of a group of the
  cloud as "the list or none": that is the shape of the cloud, not distrust.
- **A backup of the add-on**, a picked file or the last backup of the host, `openBackupToRestore`
  of the options page: the stubs of a downloaded gist are dropped, and the migration takes the
  data as a backup file (§6). From there on it is the data of a backup: `version`, and `groups`, a
  list of groups, each with a list of its tabs; any other key is there or is not.
- **A backup of another add-on**: the import functions of the options page build that same data
  of a backup themselves.

**The restore dialog** (`manage-addon-backup.vue`) gets the data of a backup and hands on the part
the user chose (`getData`): `groups` always — the chosen groups, an empty list when none is —, and
the settings, the hotkeys and `pinnedTabs` only when the user took them: their presence is the
choice. `pinnedTabs` are a choice of their own. So `restoreBackup` and
`useBrowserDefaultContainer` read the groups and the tabs of each without asking whether they are
there. A setting may be absent from the data of a restore, the default group too, and so may the
pinned tabs: `useBrowserDefaultContainer` passes an absent one by. `containers` go whenever the
file has them: the dialog does not know who names a container. The restore does, and it makes
only the containers the chosen part names (`DESIGN-GROUPS.md` §7). The dialog offers the
hotkeys whenever the backup holds their list, an empty one too: the user has removed them all, and a
restore with the clearing must not bring back those of a new install.

## 9. The order of the keys of the data that leaves the add-on

The data leaves the add-on two ways: into the gist and into a backup file, saved into the
downloads or handed to the host. On both its keys stand in one order (`addon-data.js`). So the
same data gives the same text, whichever device wrote it and in whatever order its storage keeps
the keys, but for what is not sorted (below): a backup file and the difference of two revisions
of the gist read well, and a key that stands out of its place gets into it at the first upload or
backup.

The order is a property of that text and no part of the data. The sync does not tell data apart
by the order of its keys: its merge compares values by their content (`DESIGN-CLOUD-UPLOAD.md`
§7). So the order is set by the one who hands the data out, and by nobody else: the merge cannot
break because of it, and it cannot break the merge.

**Four lists:**

- the data: `DATA_KEYS` — `version`, `groups`, then the settings as a new install has them — and
  `containers` after them;
- a group and the default group: the keys of `NEW_GROUP` of `constants.js`, the object
  `Groups.create` starts a group from. The list is the code itself: a new key of a group has one
  place;
- a saved tab: a list of `addon-data.js`, the keys in the order `Tabs.prepareForSaveTab` sets
  them — `url`, `title`, `cookieStoreId`, `groupId`, `subGroupId`, `favIconUrl`, `thumbnail`,
  `lastAccessed`, `openerOffset`;
- an item of `hotkeys`: the keys of the first hotkey of the defaults, `DEFAULT_OPTIONS` of
  `constants.js` — `value`, `action`, `groupId`. The list is the code itself here too. The order
  of these keys differs in the storage for real: a new install and the options page give
  `value`, `action`, `groupId`, and the migration entry "6" removes the keys of the older format
  and writes `value` last, so data that came from 5.x holds hotkeys in both orders.

The value of `browserSettings` has no list: nobody cares for the order of its keys, and they
stand by their names.

A key no list knows stays and stands after the known ones, by its name: `pinnedTabs` of a backup,
a key somebody wrote into the gist by hand. Nothing is dropped and no key is refused: the gist is
foreign data, and what the user put there is the user's.

The list of a saved tab lies apart from the code that saves a tab: the keys of a tab are set by
conditions, and no object holds them all. So a new key of a saved tab goes into both places. A
key that is missing from the list still stands the same on every device, after the known ones. A
test guards the list (`addon/test/addon-data.test.js`): a frozen tab the add-on saves with every
key must pass without a write. The tab is saved from a source that has a value for any key, so a
key moved or added in `Tabs.prepareForSaveTab` and not in the list fails there.

**One function** sorts, `AddonData.sortKeys`: the keys of the data, of the default group, of
`browserSettings`, of each item of `hotkeys`, of each group and of each tab of a group, in place,
and it gives the same object back. It lives in `addon-data.js`, the module that holds the data of
the add-on as one object and the passes over it: a backup and a sync both start there, and they
are the two that sort. A stub of the gist (`DESIGN-CLOUD-UPLOAD.md` §1) is sorted as a group
without tabs. An object whose keys stand in the order already is only read. The function takes
data whose tabs are saved (`Tabs.prepareForSave`): on the data as `AddonData.load` gives it, it
would move the keys of every live tab. It is called in two places:

- at the end of `syncData`, over the data of the cloud, with no condition. Whether the gist is
  uploaded is settled later and not there alone: for the first gist and for a restore of a
  revision the caller decides it after the merge. So `syncData` gives the data of the cloud in
  the order always, and whatever a sync uploads is in the order, under any trust, the first gist
  and a migrated one too;
- in `createBackup`, once, when the pinned tabs are in the data and the tabs of the groups are
  prepared for the save: a manual backup, an auto backup into the downloads and an auto backup
  through the host get the same object. The host writes its own `id` after the keys it got.

**What is not sorted:**

- the storage. Nothing depends on the order of its keys, so the creation of a group, the writes
  of the groups and of the settings and the migration know nothing of the order, and a group that
  came from older data or from the gist lies there as it came;
- the local side of a sync: it goes into the storage and into the browser, not out;
- a sub-group and a value of `containers`. Their keys stand in one order without a sort: the
  add-on builds a sub-group in two places, one function of `sub-groups.js` and the migration
  entry "6", and in both as `id`, `title`, `collapsed`, `color`, and everything else only copies
  it; a value of `containers` is a copy of the object of the browser. Only a gist
  edited by hand holds another order, and then the object stands as the device that uploaded
  holds it. A comparison by content does not see that.
