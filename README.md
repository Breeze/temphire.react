# TempHire (React + BreezeJS + .NET)

TempHire is a **reference implementation of a data-driven line-of-business application**: a
staffing company's people, with their addresses, phone numbers, rates, skills and work history,
searched in a grid and edited in a form, with validation, save and cancel - plus an AI assistant,
multi-tenancy, roles and OAuth 2.1 sign-in.

This repository is the **React** version. It is a framework conversion of
[temphire.angular](https://github.com/Breeze/temphire.angular): the same application, screen for
screen, with the Angular client rewritten in React. Both run on the same .NET server,
[temphire.server](https://github.com/Breeze/temphire.server), which is a git submodule in each
repository's `server/` folder (see [The server](#the-server)). It is meant for
anyone weighing a move from Angular to React - to see what changes, what doesn't, and how the
concepts map.

- **[REACT-FOR-ANGULAR-DEVELOPERS.md](docs/REACT-FOR-ANGULAR-DEVELOPERS.md)** - the concepts side
  by side, with examples from both versions of TempHire. Start here if you know Angular.
- **[CONVERSION-NOTES.md](docs/CONVERSION-NOTES.md)** - every Angular file and its React
  counterpart, and what changed on purpose.

Every converted file also names the Angular file it came from, so the two repositories can be read
side by side.

| | Angular version | This version |
|---|---|---|
| UI framework | Angular 22 (standalone, zoneless, signals) | **React 19** with TypeScript |
| Build | Angular CLI | **Vite 8** |
| Routing | Angular Router | **React Router 8** (data router) |
| Components | Optimus UI 2 (MIT fork of PrimeNG) | **Mantine 9** (MIT) |
| Forms | Signal Forms | Mantine `useForm`; entity inputs bound to Breeze |
| Loading data that is only shown | `resource()`, `httpResource` | **TanStack Query** (search list, usage, address suggestions) |
| State the UI shows, outside components | signals in services | **Zustand** stores (session, Quinn's conversation, toolbar) |
| Sign-in (OAuth 2.1, code + PKCE) | oidc-client-ts | **oidc-client-ts** - unchanged |
| Tests | Vitest | **Vitest** + React Testing Library |
| Data | breeze-client 3 | breeze-client 3 - unchanged |
| Server | [temphire.server](https://github.com/Breeze/temphire.server): ASP.NET Core 10, Breeze .NET 8, EF Core 10, OpenIddict | the same server |

---

## Prerequisites

- [.NET SDK](https://dotnet.microsoft.com/download) 10.0 or later
- [Node.js](https://nodejs.org) **26**, any minor version: `.node-version` pins only the major version
  (`nvs auto` picks the newest installed 26.x)
- SQL Server **LocalDB** (Visual Studio's "Data storage and processing" workload, or SQL Server
  Express), or any SQL Server - see the server's
  [prerequisites](https://github.com/Breeze/temphire.server#prerequisites).  An instance with
  Full-Text Search gives Quinn a better search of the people's summaries and past jobs; see
  [Full-Text Search or keyword search](#full-text-search-or-keyword-search)
- For Quinn: [Ollama](https://ollama.com) with `qwen3:4b-instruct` (the default), or an Anthropic
  API key for Claude - see [Quinn](#quinn).  Ollama needs a GPU with at least 4 GB of video
  memory for the default model: an NVIDIA card, some AMD cards, or Apple Silicon on a Mac.
  Without one it runs on the processor, which is slow.  Even with a GPU it answers nowhere near as
  fast as Claude, though the more powerful the GPU, the faster it is

## Running it

The server is a git submodule, so clone with `--recurse-submodules`:

```
git clone --recurse-submodules https://github.com/Breeze/temphire.react.git
```

In a clone made without it, run `git submodule update --init` once.  After a `git pull` that moves
the submodule to another commit, run `git submodule update` to check that commit out.

Then two terminals; the server first, because the client loads its Breeze and validation metadata
from it.

**1. Server** (`http://localhost:5100`)

```
cd server/TempHire.Server
dotnet run
```

On first start it creates and seeds its two databases, `TempHireReact` and `TempHireReactIdentity`:
two companies, two users each, and 25 staffing resources per company.  The port and the database
names are this version's, set in `server.appsettings.json` (see
[Next to the Angular version](#next-to-the-angular-version)).  It also describes its API with
Swagger UI, at `http://localhost:5100/swagger`, where its root redirects; sign in with
**Authorize** (see the server's [Swagger](https://github.com/Breeze/temphire.server#swagger)).

**2. Client** (`http://localhost:5173`)

```
cd client
npm install
npm start
```

Vite opens the app; it sends you to the server's sign-in page. Sign in as one of the
[sample users](https://github.com/Breeze/temphire.server#sample-users), such as `anna@harbor.test`
(an Editor at Harbor Staffing) or `ben@harbor.test` (a Reader there). The password is
**`password`** for all of them, and in development the sign-in page lists them for one-click
sign-in.

### Next to the Angular version

The two versions can run at the same time. This one uses ports 5100 (server) and 5173 (client),
where the Angular version uses 5000 and 4200, and its own databases, so neither touches the other's
data. The server is the same; `server.appsettings.json`, in this repository's root, gives it this
version's URL, databases and dev-server origin, overriding its `appsettings.json` (see
[In a client repository](https://github.com/Breeze/temphire.server#in-a-client-repository)). The
two share the server's user secrets, so a Claude API key stored for one is used by both.

### Building for production

```
cd client
npm run build:server     # builds into ../server/TempHire.Server/wwwroot
cd ../server/TempHire.Server
dotnet run -- --environment Production --urls "https://localhost:5101;http://localhost:5100"
```

The server then serves the app itself at `https://localhost:5101`.  The `--` hands `--environment`
to the server: `dotnet run` has an `--environment` option of its own, which only sets an environment
variable, so without it the launch profile's `Development` stays: the sign-in page lists the sample
users, errors carry stack traces and Swagger UI runs.

Outside Development the server needs two certificates for its OAuth tokens, set through environment
variables, and serves sign-in over HTTPS only, hence the HTTPS URL next to the HTTP one from
`server.appsettings.json`.  The server's
[Running in Production](https://github.com/Breeze/temphire.server#running-in-production) shows how
to make the certificates and point the server at them; [Running in Docker](#running-in-docker)
below is a complete configuration.

### Running in Docker

`Dockerfile` builds one image with the server and the client, and `compose.yaml` runs it next to
SQL Server with Full-Text Search, in the Production environment over HTTPS:

```powershell
.\docker\New-TempHireSecrets.ps1    # passwords and certificates, in ~/.temphire/docker
docker compose up --build -d        # then https://localhost:8444
```

It is the Angular version's Docker setup, on port 8444 where that one uses 8443, so both can run
at once.  The two read the same secrets from `~/.temphire/docker`: if you have run the script in
temphire.angular, skip it here.  [docker/README.md](docker/README.md) has the details: what the
script creates, the SQL Server image with Full-Text Search, Quinn with Ollama or Claude, the
volumes, and what to change for a real deployment.

### Tests and checks

```
cd client
npm test                 # Vitest, in watch mode; npx vitest run for a single run
npm run lint             # ESLint, including the React Hooks rules
npm run typecheck        # TypeScript

cd ../server
dotnet test TempHire.Server.Tests   # saves, rules, sample data, queries, who may call what
```

---

## How the React client is built

The short version, for orientation; [REACT-FOR-ANGULAR-DEVELOPERS.md](docs/REACT-FOR-ANGULAR-DEVELOPERS.md)
explains each point.

- **Services in context.** `createAppServices` (`core/services/app-services.tsx`) creates the
  long-lived services once - the entity manager provider, the unit-of-work manager, the auth
  service - and `AppServicesProvider` puts them in React context, where components get them with
  `useServices()`. That is the app's dependency injection.
- **Breeze entities and rendering.** Breeze entities are mutable; React re-renders on state
  changes. The unit of work bridges the two: it notifies its subscribers whenever an entity in it
  changes, and a component that calls `useUnitOfWork(unitOfWork)` renders again. Inputs bound to an
  entity property (`core/validation/EntityFields.tsx`) write straight to the entity and show its
  validation errors (see [Validation](#validation)). An edit typed back to the loaded value is no
  edit: the unit of work returns the entity to Unchanged, so Save is disabled again and leaving the
  page doesn't ask.
- **One fetch for everything.** `apiFetch` attaches the access token, renews it before it expires,
  and signs in again on a 401. Breeze is configured to use it too.
- **Routing.** React Router loaders check the session and the roles before a page renders - what
  Angular's guards did - and `useBlocker` asks before leaving Resource Management with unsaved
  edits.
- **When the server can't be reached**, the loaders fail, and the routes' `errorElement`
  (`RouteError`, in `server-unreachable/`) shows a page that says so in place of the one the user
  asked for.  The address stays the same, so reloading the browser tries again, as the page's Try
  again button does (`useRevalidator`).  The tokens are kept: only an answer from the server ends a
  session, so an outage doesn't sign anyone out.  `isServerUnreachable` recognizes such a failure as
  `fetch`, Breeze and oidc-client-ts report it, and `showError` uses it too.
- **Dialogs** are promise-returning functions (`openDialog`, `confirm`, ...) over Mantine's modals.
  They resolve with what the user chose: a message box with its button (`'ok'`, `'cancel'`, ...), a
  dialog with its result or `undefined`.  Cancelling is an answer, not an error.
- **Errors** go to one place.  `main.tsx` passes the window's `error` and `unhandledrejection` events
  to `showError`, and an `ErrorBoundary` catches errors thrown while rendering - together what
  Angular's global `ErrorHandler` does.  A command that fails, called from a click, reaches
  `showError` that way; components catch only an error they act on, such as rolling back a
  failed delete.

### The React Compiler

The [React Compiler](https://react.dev/learn/react-compiler) memoizes components at build time: it
adds what `useMemo`, `useCallback` and `React.memo` would add by hand, so a value, a callback or a
stretch of JSX is reused while its inputs are unchanged.  TempHire runs it through Babel
(`vite.config.ts`) in **annotation mode**: only a component that starts with the `'use memo'`
directive is compiled.

| Compiled | Not compiled |
|---|---|
| `Home`, `FrameworkMark`, `QuinnLogo`, `MessageBox`, `ResourceSearch` (its rows are plain DTOs), `Usage` (plain data from the API), `Quinn` (its conversation is a new snapshot on every change), `QuinnQuestion` (a question from that snapshot), `App`, the shell (the session and the toolbar groups are snapshots from Zustand stores) | The resource screen, its sections and cards, the `Entity*` inputs, `AddressLine1Input`, the name editor and `ItemSelector`: they render Breeze entities.  The providers: they hold mutable services. |

**Why not the components that render Breeze entities.**  The compiler decides what changed by object
identity, and assumes props and state are never changed in place.  Breeze entities are changed in
place: `address.city = 'Spokane'` changes the same `address` object, and the component re-renders
because `useUnitOfWork` says an entity changed, then reads the new value.  A compiled component
sees the same `address` it saw before and reuses what it built from it.  This was tried: with
`'use memo'` in the address card, the card still re-renders, but it shows the old city, and
`ResourceAddress.spec.tsx` fails ("expected 'Tacoma' to be 'Spokane'").  The compiler raises no
error for it, so nothing but a test would catch it.  Compiling those components would mean giving
them immutable snapshots of the entities, or the unit of work's version as a prop, which would
change how the client works for a speed-up its screens don't need.

**Marking another component.**  Add `'use memo'` only to a component whose props are plain values
and whose state changes by replacement: never one that takes an entity, a unit of work, or a
service object that changes in place.  `panicThreshold: 'all_errors'` fails the build if the
compiler can't compile a marked component, so a mark is never silently ignored.  The `react-hooks`
lint rules, written for the compiler, check every component either way.

### Entity classes are generated

The classes in `client/src/app/core/model` are generated from the server's model by Breeze's
entity generator, as in the Angular version:

```
cd client
npm run model               # export the metadata from the server, generate, then write the display names
npm run model:generate      # generate from the checked-in metadata.json only
npm run model:display-names # write display-names.metadata.json for the validation editor only
```

See `client/src/app/core/model/README.md` for which parts of those files you may edit.

---

## Quinn

A round button in the bottom right corner opens a chat pane with **Quinn**, who answers questions
about your company's staffing data in plain language. The people Quinn mentions are links that
open them in Resource Management. Quinn runs in the server, which exposes the data as an MCP server
at `/mcp`; it calls the tools with your own access token, so it sees only your company's data, and
only if your role allows.  Up and Down in the question box bring back the questions asked so far,
as in a shell, to send one again or change it first (`PromptHistory`).

Quinn's "today" is the user's date: each question also sends the browser's time zone (`timeZone`,
such as `America/Los_Angeles`), and the server works out the date there. See
[Dates](https://github.com/Breeze/temphire.server#dates) in the server's README.

An **editor** can also ask Quinn to change an existing address or phone number of a staffing
resource, an experiment in letting Quinn change data.  If the person has several addresses or
phone numbers, or the address service finds several matches, the pane shows them as radio buttons
with OK and Cancel; before anything is saved, it shows the current and the new value with Confirm
and Cancel (`QuinnQuestion`).  A new phone number is checked with the phone number rules and
written as `(206) 555-1234`, as the phone card does, before Quinn asks which phone number to
change: an invalid one goes no further.  Those questions come from the server's
tools, and the user answers them, not Quinn: see
[Changing an address through Quinn](https://github.com/Breeze/temphire.server#changing-an-address-through-quinn)
and [Changing a phone number through Quinn](https://github.com/Breeze/temphire.server#changing-a-phone-number-through-quinn).
Once the change is saved, the search list and the open resource refresh (`EventAggregator.savedElsewhere`);
if the user is editing that resource with unsaved changes, `ResourceMgt` asks whether to discard
them, and if not, refreshes the rest and keeps their changes for them to save.

The `Agent` section of `server/TempHire.Server/appsettings.json` picks the model: **Ollama**
(default, local) or **Claude**.

- **Ollama:** install it from <https://ollama.com/download>, then `ollama pull qwen3:4b-instruct`.
- **Claude:** run `server/Set-ClaudeApiKey.ps1 -UseClaude` in PowerShell; it prompts for the API
  key and stores it in the server's user secrets, never in `appsettings.json`. `-UseOllama`
  switches back.

**How good Quinn's answers are depends on the model.**  The default, `qwen3:4b-instruct` through
Ollama, is free and local, and fine for trying out questions, but it misses things that Claude gets
right, and it is poor at changing addresses and phone numbers: it loses track of the steps, and has
said a change was saved when it wasn't.  Nothing is saved without the user's Confirm, so the data
stays safe, but trust the pane and the refreshed record, not Quinn's words.  Claude gives much
better answers.  If the hardware supports it, Ollama has larger and better models (such as
`qwen3:8b` or `qwen3:14b`) that should give better results; the model is a setting in the server's
configuration, `Agent:Ollama:Model`.  See
[Ollama or Claude](https://github.com/Breeze/temphire.server#ollama-or-claude).

**Budgets.**  Answers from a paid model cost money, so the server gives each user and each company a
budget in dollars per day, week and month, for each model: as shipped, $0.50 a day per user and $10
a month per company for Claude (about 38 and 770 questions); Ollama is free and unlimited.

- **The user menu.**  The signed-in user in the top right corner opens a menu with **Usage** and
  **Logout**.
- **The usage page** (`client/src/app/usage/`, route `/usage`) shows, per model, what Quinn's
  answers cost you and your company today, this week and this month, against the budgets, with the
  tokens they took.  Bars turn amber at 80% and red when a budget is used up; an unlimited model
  shows its tokens only.
- **Quinn's pane** reads the same figures when it opens and after every answer.  While a budget is
  used up it says which one and how long until it starts over, counting down, and disables the
  question box until then; the server refuses such a question anyway.  A budget can be overrun
  slightly: the question that crosses it is answered in full.

The server's README describes [how Quinn works](https://github.com/Breeze/temphire.server#how-it-works),
[compares the two models](https://github.com/Breeze/temphire.server#ollama-or-claude), and covers
[setting up Ollama](https://github.com/Breeze/temphire.server#setting-up-ollama),
[setting up Claude](https://github.com/Breeze/temphire.server#setting-up-claude) and
[the budgets](https://github.com/Breeze/temphire.server#budgets-usage-and-quotas) - what they buy,
how usage is counted, and how to change the budgets or the prices - in detail.

### Full-Text Search or keyword search

Quinn finds people by what their summaries and past jobs say, such as languages, degrees and
certifications (*Who speaks French?*, *Who has a bachelor's degree?*), with the server's
`staffing_resource_free_text_search` tool.  It searches in one of two ways, chosen by the server's
`FreeTextSearch:UseFullTextSearch` setting:

| | Keyword search (the default) | SQL Server Full-Text Search |
|---|---|---|
| Needs | Any SQL Server, LocalDB included | A SQL Server instance with Full-Text Search installed |
| Matches | The words of the question, without common words and simple endings ("speak" finds "speaks"), but not other forms of a word ("spoke"); it can match a word inside another | Every form of each word (`FREETEXTTABLE`) |
| Ranks people | By how many of the words it finds | By relevance |
| Quinn says, the first time in a conversation | That the database doesn't support full-text search, so the answer may miss people, and that a SQL Server with Full-Text Search gives better answers | That it used SQL Server's full-text search |

The setup in [Running it](#running-it) runs on LocalDB, which never has Full-Text Search, so it uses
the keyword search.  [Running in Docker](#running-in-docker) uses Full-Text Search: its SQL Server
image has it, and `compose.yaml` turns it on.

To use Full-Text Search when running the server yourself, point it at a SQL Server instance that has
it and turn the setting on.  The SQL Server Developer, Standard and Enterprise Editions have it if
"Full-Text and Semantic Extractions for Search" was checked in setup, and so does SQL Server 2025
Express (before 2025, only Express *with Advanced Services*).  `SELECT
SERVERPROPERTY('IsFullTextInstalled')` returns 1 on such an instance.  The command line overrides
the LocalDB connection strings in `server.appsettings.json`; for the default instance on this
machine:

```
cd server/TempHire.Server
dotnet run -- --FreeTextSearch:UseFullTextSearch=true "--ConnectionStrings:TempHire=Server=localhost;Database=TempHireReact;Trusted_Connection=True;TrustServerCertificate=True" "--ConnectionStrings:TempHireIdentity=Server=localhost;Database=TempHireReactIdentity;Trusted_Connection=True;TrustServerCertificate=True"
```

For a named instance, write `Server=localhost\SQLEXPRESS` (or its name).  The server creates and
seeds the databases there as it does on LocalDB, and creates the full-text catalog and indexes at
startup if they are missing, so it works on an existing database too.  On an instance without
Full-Text Search, it stops at startup and says so.  See the server's
[Full-Text Search (optional)](https://github.com/Breeze/temphire.server#full-text-search-optional).

## Validation

> Validation uses IdeaBlade Validation 0.4.1: [`ideablade-validation`](https://www.npmjs.com/package/ideablade-validation)
> on npm and [`IdeaBlade.Validation`](https://www.nuget.org/packages/IdeaBlade.Validation) on NuGet.
> As with any 0.x version, its API may still change between minor versions.

The rules are the server's, in two places: the entities' data annotations (`[Required]`,
`[StringLength]`), which reach the client in the Breeze metadata, and the validation metadata
(`server/TempHire.Server/Validation/validation.metadata.json`) for the rules annotations cannot express -
U.S. addresses with a state and a ZIP code, phone numbers in any of the common U.S. formats, with an area code and exchange the North
American Numbering Plan can have (written
as `(206) 555-1234` when the user leaves the field, and stored that way by the server's save
whatever the client sends), rates (not negative, at most two decimal
places), a plausible date of birth (neither in the future nor more than 123 years ago), work
experience that starts on or after the date of birth, isn't in the future and ends after it starts
or not at all (the current job), and a resource with at least one address and one phone number,
at most one of each type, one rate per type and no skill twice (whatever its case), who is at least 18 years old when hired.  Both are
read by [IdeaBlade.Validation / `ideablade-validation`](https://github.com/Breeze/ideablade-validation) ([docs](https://breeze.github.io/ideablade-validation/)),
which surfaces every rule as the same kind of `ValidationError` on both sides; the server's README
describes the server half in [Validation](https://github.com/Breeze/temphire.server#validation).
On the client:

- **At sign-in** `EntityManagerProvider` loads the validation metadata (`api/validation/Metadata`)
  next to the Breeze metadata, gives it Breeze's display names (`displayNameMetadata`) and installs
  it into Breeze (`installBreezeValidators`), so Breeze runs every rule before a save.
- **The app's validation service** is created in `createAppServices` and provided by
  `<ValidationProvider>` in `main.tsx`.  Resource Management has its own
  (`useValidationScope(unitOfWork.entityStore)`), whose entity store is the unit of work being
  shown.  It also validates that unit of work continuously (`validateEntityStore()`): every live
  entity against every rule, sync and async, the metadata's and Breeze's, again whenever an entity
  changes.  The tab marks and the address and phone rules follow that one result.  Save doesn't:
  it is enabled whenever there are changes.  Saving goes
  through `SaveHandler` (`core/services/save-handler.ts`, `useServices().saveHandler`), which
  every workspace uses: it validates the unit of work again when Save is clicked
  (`validateEntityStoreOneTime`), since the continuous result catches up with an edit a moment
  later and a Save clicked right after an edit would otherwise miss it.  Nothing is saved while
  any rule is broken, async ones included: the handler shows every error and says why.  After
  every save (a deletion too), each unit-of-work manager drops its shared cache, on the saved event
  (`EventAggregator`), so the read-only views re-read what was saved.
- **Entity editors** wrap each card or row in `<ValidationForm model={entity}>`, which validates the
  whole entity; each `Entity*` input (`core/validation/EntityFields.tsx`) shows the errors to show
  about its property (`useFieldValidation`), and reports the user's edits and leaving the field
  with `markTouched`.  Breeze's own rules reach the inputs through the `breeze` validator, the same
  way as the server's.  A rule about two fields shows on both: "at least 18 years old when hired"
  names both dates, and changing either re-checks the other.
- **A new resource is not all red at once.**  `ResourceMgt` creates an `ErrorVisibility` with
  `breezeIsNew`, reports the unit of work's validation to it (`observeEntities`), and provides it
  to the detail (`ErrorVisibilityProvider`); validation itself is unchanged.  Loaded entities show
  all their errors.  A new one - a resource, or an address or phone number added to one - starts
  with its first errors hidden: a field's show once the user edits or leaves it, and an error the
  user causes shows at once, on every field it is about, touched or not.  Save stays enabled while
  rules are broken: clicking it shows every error, and a "Not saved" notification says why nothing
  happened and where to look.  An entity added after that starts with its errors hidden again.  The library's
  [Showing errors](https://breeze.github.io/ideablade-validation/concepts#showing-errors-error-visibility)
  describes the rules.
- **Rules about a whole entity**, such as "at least one address", have no field.  Validating the
  whole unit of work keeps them current - deleting a resource's last address breaks the resource's
  rule without changing the resource - and the address, phone, rate and skill lists show them from the same
  result (`useEntityStoreValidation()`), through `useShownErrors`, so they follow the same rules: a
  new resource's messages show on a save attempt, or when the user deletes the last address or
  phone number.  A new resource starts without an address or a phone number, and the last one of
  each can be deleted, so the rule is the user's to satisfy.
- **Rule groups pick out the errors a list shows.**  The resource's address rules, "at least one
  address" and "one address per type", are in the metadata's `addresses` group, and its phone
  number rules in `phoneNumbers`; "one rate per type" is in `rates`, and "each skill only once" in `skills`.  Each list shows the
  resource's errors of its group (`error.group`) above its rows.  "One per type" is a rule on the
  resource over its own addresses, not the library's `unique` validator on the address type:
  `unique` compares a value with every entity of the type, and a type is only unique within a
  resource.  So two Home addresses are one error, on the resource, and on save the server checks
  it against the resource's stored addresses too.
- **Tabs with errors are marked.**  Each detail tab shows a red count of the errors it has to show,
  so a problem on a tab the user is not looking at does not have to be hunted for.  The counts come
  from the same validation of the unit of work, not from the fields, so they don't depend on which
  tab is open, and follow the error visibility (`useErrorVisibility()` and
  `useErrorVisibilityVersion()` in `ResourceDetail`): a new resource's tabs are marked once the
  user breaks a rule or tries to save.  `resource-tabs.ts` places each error on a tab by the type of
  its entity, and the resource's own rules by their group; its test fails for an entity type or a
  group nobody has placed.
- **The name editor** validates a `ResourceName` view model with the service
  (`core/validation/client-validation-metadata.ts`); its properties inherit `StaffingResource`'s
  Breeze rules with `from`, so nothing is restated.  It shows a name's errors once the user has
  left its field (Mantine's `validateInputOnBlur`), not through the screen's `ErrorVisibility`, and
  OK waits until the names are valid.
- **Display names live in one place**, `core/model-display-names.ts`, and the validation messages
  use them too.

### On the server: validating the database as it will be after the save

The server checks every save against the same metadata, and not only against what the save holds:
it loads the related entities the rules read, applies the save on top, and validates **the
database as it will be after the save**.  So a rule that two users break together - each deleting
a different one of a resource's two addresses - is caught even though neither save was wrong on its
own, and no concurrency check would catch it.  The code that loads those entities is TempHire's
own, written from its model, and an AI coding assistant can keep it in step with the rules.  The
server's README explains it in
[Validating the database as it will be after the save](https://github.com/Breeze/temphire.server#validating-the-database-as-it-will-be-after-the-save).

### Concurrency

Every entity the client can save has a `RowVersion`, and a save that would overwrite or delete a
row someone else saved in the meantime fails with a concurrency conflict (409); see
[Concurrency](https://github.com/Breeze/temphire.server#concurrency) in the server's README.  The
client tells the user so, in plain words, rather than showing the database's message: someone else
changed this data, so click Refresh to load the latest, then make the changes again and save
(`CONCURRENCY_CONFLICT` in `core/services/error-handler.ts`).

Two users who add the same skill don't conflict in that sense, since no record was changed by both:
the second save breaks a rule, but only on the server.  The client then shows the rule's message
and the same advice to refresh (`REFUSED_BY_SERVER`).  After a Refresh that discarded changes, a
message says so, since the other user's skill looks just like the one that was refused.

Refreshing goes through `RefreshHandler` (`core/services/refresh-handler.ts`, `useServices().refreshHandler`), which every
workspace uses, as it does `SaveHandler`: it asks before discarding changes, calls the unit of
work's `refresh()`, has the workspace reload, and shows that message.  `refresh()` is announced as an
event (`EventAggregator`), on which every unit-of-work manager drops its shared cache, as after a
save, so Cancel doesn't go back to data older than what the sandbox has just loaded.

### Editing the rules

The rules can be edited by hand, or in the
[IdeaBlade Validation Editor](https://github.com/Breeze/ideablade-validation-editor), a desktop app
that writes the metadata through forms and checks it with the library as you type.  Open
`temphire.ivproj` at the root of this repo in it: that opens both metadata files, the server's
`validation.metadata.json` and the client's `client-validation-metadata.ts`, and loads what the
forms and the code completion in expressions offer: the entities from `client/metadata.json`
(regenerated with `npm run model`), the list projection in `core/projections/`, and the name
editor's `ResourceName` (`ResourceNameEditor.tsx`).  A new file in `core/projections/` is picked up
as soon as it's written.  `client/display-names.metadata.json` gives the editor the
properties' display names, so the rules it shows and prints (Print Rules, Export Rules as PDF) name
fields as the app does.  The app doesn't read it: its display names are set in code, in
`core/model-display-names.ts`, and `npm run model` writes the file from that code after
regenerating the entity classes.  After changing a display name there, run
`npm run model:display-names`; `-- --check` reports whether the file is out of date.

## The server

The server is **ASP.NET Core 10** with the **Breeze .NET server 8** and **EF Core 10** on SQL
Server, shared with the Angular version.  It lives in its own repository,
[temphire.server](https://github.com/Breeze/temphire.server), included here as a git submodule in
`server/`, and its README documents it.  In short, it:

- serves the Breeze metadata, queries and saves, and the validation metadata, and checks every
  save against the same rules as the client, on the database as it will be after the save;
- confines each user to their company's data, the company taken from their email domain;
- suggests U.S. addresses as an editor types the first address line, and picking one fills the
  address form: [address completion](https://github.com/Breeze/temphire.server#address-completion),
  from OpenStreetMap data through Photon, with no API key;
- signs users in as its own OAuth 2.1 authorization server, with ASP.NET Core Identity and
  OpenIddict, and enforces the Editor and Reader roles;
- runs Quinn, with an MCP server that other MCP clients such as Claude Code can use as well -
  with this version's port:

  ```
  claude mcp add --transport http temphire-react http://localhost:5100/mcp
  ```

- creates, migrates and seeds its databases on startup.

What this version sets differently - the server's URL, its databases and the dev server's origin -
is in `server.appsettings.json` (see [Next to the Angular version](#next-to-the-angular-version)).

**Architecture diagrams.**  The server repository also documents the whole application as a
[C4 model](https://github.com/Breeze/temphire.server/blob/main/docs/ARCHITECTURE.md): its system
context, its containers (both clients, the server, the two databases) and the server's components.
[Quinn's architecture](https://github.com/Breeze/temphire.server/blob/main/docs/QUINN-ARCHITECTURE.md)
shows the assistant's components, the flow of a question and of a change, and why it is built that
way.

The sections of its README:

- [Running it](https://github.com/Breeze/temphire.server#running-it), with the
  [sample users](https://github.com/Breeze/temphire.server#sample-users),
  [Swagger](https://github.com/Breeze/temphire.server#swagger) and the
  [tests](https://github.com/Breeze/temphire.server#tests)
- [Quinn, the assistant](https://github.com/Breeze/temphire.server#quinn-the-assistant):
  [how it works](https://github.com/Breeze/temphire.server#how-it-works),
  [Ollama or Claude](https://github.com/Breeze/temphire.server#ollama-or-claude),
  [setting up Ollama](https://github.com/Breeze/temphire.server#setting-up-ollama),
  [setting up Claude](https://github.com/Breeze/temphire.server#setting-up-claude)
- [Multi-tenancy](https://github.com/Breeze/temphire.server#multi-tenancy):
  [query limits](https://github.com/Breeze/temphire.server#query-limits)
- [Users and sign-in](https://github.com/Breeze/temphire.server#users-and-sign-in):
  [using TempHire's MCP server from Claude Code](https://github.com/Breeze/temphire.server#using-temphires-mcp-server-from-claude-code),
  [roles](https://github.com/Breeze/temphire.server#roles),
  [adding an external provider such as Microsoft Entra ID](https://github.com/Breeze/temphire.server#adding-an-external-provider-such-as-microsoft-entra-id)
- [Validation](https://github.com/Breeze/temphire.server#validation):
  [validating the database as it will be after the save](https://github.com/Breeze/temphire.server#validating-the-database-as-it-will-be-after-the-save),
  [concurrency](https://github.com/Breeze/temphire.server#concurrency)
- [Address completion](https://github.com/Breeze/temphire.server#address-completion)
- [The database schema](https://github.com/Breeze/temphire.server#the-database-schema) and
  [using a different database](https://github.com/Breeze/temphire.server#using-a-different-database)
- [Configuration](https://github.com/Breeze/temphire.server#configuration),
  [layout](https://github.com/Breeze/temphire.server#layout) and
  [known gaps](https://github.com/Breeze/temphire.server#known-gaps)

**Changing the server.**  `server/` is a clone of temphire.server: commit and push there, then
commit the submodule's new commit here, so this repository records which server version it runs
with.

---

## Layout

```
temphire.react/
├── server.appsettings.json         # what the server does differently for this version
├── server/                         # git submodule: temphire.server (see its README's Layout)
│   ├── TempHire.slnx
│   ├── TempHire.Model/             # entities, DbContexts, migrations, sample data
│   ├── TempHire.Server/            # Breeze, validation, OAuth, Quinn and MCP
│   └── TempHire.Server.Tests/      # saves, rules, sample data, queries, who may call what
├── temphire.ivproj                 # IdeaBlade Validation Editor project (see Editing the rules)
└── client/
    ├── metadata.json               # Breeze metadata exported from the server
    ├── display-names.metadata.json # display names for the validation editor (npm run model:display-names)
    ├── vite.config.ts              # build, dev server and tests
    └── src/
        ├── main.tsx                # start-up: providers, Breeze, the router
        ├── styles.css              # the app's look
        └── app/
            ├── App.tsx             # the shell: toolbar, page, Quinn
            ├── app.routes.tsx      # routes, loaders, lazy pages
            ├── core/
            │   ├── model/          # generated entity classes
            │   ├── services/       # auth, apiFetch, Breeze managers, units of work, dialogs, toolbar
            │   ├── hooks/          # useUnitOfWork, useBusy
            │   ├── validation/     # the Entity* inputs, the client validation metadata
            │   └── theme/          # the Mantine theme
            ├── auth-callback/      # where sign-in returns to
            ├── server-unreachable/ # shown in place of a page when the server can't be reached
            ├── home/
            ├── resource-mgt/       # the workspace, its search, detail, dialogs and sections
            ├── quinn/              # the chat pane
            └── usage/              # Quinn's usage and budgets, from the user menu
```

## Configuration

| Setting | Where | Notes |
|---|---|---|
| `urls`, `ConnectionStrings:*`, `AllowedClientOrigins` | `server.appsettings.json` | This version's server URL (`http://localhost:5100`), databases (`TempHireReact`, `TempHireReactIdentity`) and dev server origin (`http://localhost:5173`), overriding the server's `appsettings.json` |
| Ports | `server.appsettings.json`, `client/vite.config.ts` | 5100 and 5173; the client's `environment.ts` names the server's |
| `Agent:*` | `server/TempHire.Server/appsettings.json`, user secrets | Quinn's model and budgets (`Agent:Quotas`); see [Quinn](#quinn) |

The server's other settings are in [its README](https://github.com/Breeze/temphire.server#configuration).

## Working on it with an AI assistant

Changing TempHire, or building an application like it? [IdeaBlade
docs](https://github.com/Breeze/ideablade-docs), from the same team, is an MCP server that gives AI
coding assistants such as Claude Code the current documentation and code of Breeze 3, the Breeze
.NET server, IdeaBlade Validation and TempHire itself, all three repositories. Assistants mostly
remember Breeze 1.x and 2.x, and nothing of IdeaBlade Validation; with it, they look up the current
API, and find the TempHire file that already does what they are about to write, as short passages
with their source and a link.

You run it yourself, in one Docker container, and a Claude Code plugin adds the skill that tells
Claude to look things up before writing code. The Breeze 3 docs [set it up in three
steps](https://breeze.github.io/breeze-client-v3/guide/ai-assistants#set-it-up-with-claude-code).

It is not TempHire's own MCP server, which is Quinn's and lets an MCP client work with TempHire's
data ([using it from Claude
Code](https://github.com/Breeze/temphire.server#using-temphires-mcp-server-from-claude-code)).

## Known gaps

- **The main bundle is large**: about 740 kB, 230 kB compressed - React, Mantine and Breeze - and
  Vite warns about it. The pages themselves load as separate chunks.
- **No end-to-end tests.** There are unit tests on both tiers: about 180 in the client (Vitest and
  React Testing Library) and about 300 on the server.  The client's cover:
  - the shell and its toolbar, and asking before leaving a page;
  - the services: the sign-in guard and token handling, the API fetch, the dialogs, the error
    handler, the save handler and the staffing resource repository;
  - a server that can't be reached: the page that says so, and staying signed in;
  - the data: loading the metadata, the units of work and their manager, dates in different time
    zones, and what a save and signing out do to cached queries;
  - validation: the server's rules as the client runs them, the field bindings and display names;
  - Resource Management: the search box, the address list, address suggestions, formatting phone
    numbers, the tabs' error marks and the "Not saved" message;
  - Quinn's pane, conversation, a tool's questions and links to people, and the usage page.

  The server's are listed in [its README](https://github.com/Breeze/temphire.server#tests).  The
  screens themselves were checked by hand in a browser.
