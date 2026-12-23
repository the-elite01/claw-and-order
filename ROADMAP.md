# Claw & Order roadmap

A running list of what's planned and what has shipped. "Up next" is the next version.

## Up next

- Prize lockers with mixed box sizes, made easy to find: the add-machine screen shows small, medium and large together, with a spot for how many of each, for example 5 small and 2 large. Boxes are numbered in order (1 to 5 small, 6 and 7 large), and the numbers can be changed. Add boxes on the machine's card works the same way. (1.4.0 can mix sizes, but only by adding one size at a time, and that's easy to miss.)
- Routes: a new Routes tab, separate from Locations.
  - Each route has a name. Inside it are its stops (locations), and the machines at each stop.
  - Route machines also show on the Machines tab, so each one is entered once and its prizes can be tracked. The tab has drop-down sections that open and close, with route machines kept apart from the main location's machines.
  - Each machine's price per play is set in credits, cash or tokens: for example 10 credits on a swiper machine, or $1 on a cash machine. For credits and tokens there is also a setting for what one is worth in dollars, so money can be worked out.
  - Each route machine tracks two counters: tokens or credits in, and prizes or tickets out.
  - On a visit, record both counters and the income since the last visit, with cash and card entered separately. The app works out what went in and came out since the last reading, and uses the price per play to turn that into plays. The first reading is only a starting point.
  - One quick collection screen per stop, made for a laptop on the road: pick the stop, then go down its machines entering the counters, money and prizes restocked, all on one page. It replaces the spreadsheet used on collections today, so it covers the same things: plays, money earned, wins on prize games, and how many prizes to restock.
  - The app works out wins from the prizes-out counter, and takes them off what's in the machine. Set how many prizes each machine holds when full, and it shows how many are needed to fill it back up.
  - If a counter reads lower than last time, the app asks whether it was a typo or the counter was replaced or started over.
  - Earnings are split with the location's owner. Type in any percentage, and choose whether it comes off total income or what's left after costs. Costs are the prizes that went out, plus a spot to enter other costs. Set this once for each stop, and change it on any machine that's different (for example, a game with no prizes). The report shows the owner's share and yours.
  - Weekly or monthly report per route: plays, prizes or tickets out, cash, card and total earnings, and the split, for each machine and stop and for the whole route.
  - Counter and cash check: if the counter says $200 but $160 was collected, the app flags it right there on the collection screen, to catch miscounts, bad counters or missing cash. It's only a warning, so the collection can still be saved, with a note.
  - Collection receipt: one page for each stop, to print or save as a PDF, with the total, the split and a signature line for the location's owner. It carries the business name and logo.
- Business name and logo: in a new settings screen, type in a business name and upload a logo picture. They show large at the top of the app, logo next to the name, with a smaller "Powered by Claw & Order" under them. They also go on printed reports, and on saved ones where the file type allows a picture. Either one can be left out, and with both left out the top stays as it is now. The logo is saved with the app's data, so backups include it.
- Spreadsheet upload: bring in plays and money from any Excel or CSV file. People log things in their own way, so there's no set format.
  - The app guesses which column is which (machine, date, plays, money, wins and so on), and the person fixes any it got wrong.
  - A preview shows what will be added before anything is saved.
  - The app remembers the column choices for the next file with the same layout.
  - A blank template to download, for anyone starting fresh.
- Monthly report: save plays, money made, wins and prize costs per machine to a spreadsheet. The app offers to save one before a reset, including Reset all.
- Restock list: one printable page of what's running low in storage, and which machines or locker boxes need filling.

## Later, no version picked yet

After routes, these two come in this order. They may wait a while.

1. Logins and syncing: sign in and see the same data on every computer and phone. Needs an online database, which will likely cost a monthly fee as it grows.
2. Phone version: a web app for iPhone and Android, with no app store. Open a link, log in and add it to the home screen. Needs logins and syncing first. It's a smaller version for use on the floor:
   - Enter counters, cash and card income on a route.
   - Count machines, and record refills, wins and repairs.
   - Scan a QR sticker to open that machine.
   - Save entries when there's no signal and send them later.

Also for later, in no set order:

- Card system reports: import a downloaded report file from Amusement Connect first (waiting on a sample Game Revenue export), then Intercard and others. Builds on the spreadsheet upload, with each game or swiper number matched to a machine. Each system's report will likely be laid out differently, so a sample from each one helps. This stays in the app even after automatic reports are added, for anyone who doesn't want to connect an account.
- Payment system connections: bring card sales in from the card readers on machines, matched to each machine, so they don't have to be typed in.
  - Nayax first, suggested for the version after routes. The operator makes a token in their Nayax account (Account Settings > Security and Login > User Tokens) and types it into the app. See the [Nayax docs](https://devzone.nayax.com/docs/manage-data-operations/lynx-api/security).
    - The token gives full access to the account, so it's stored encrypted on that computer and never goes in backups or this repo.
    - Nayax only gives each machine's most recent sales, not a range of dates. The app has to check regularly while it's open and skip sales it already has, so sales can be missed if it stays closed too long.
    - Still to find out: whether their account is allowed to make a token, and whether cash sales are included.
  - Cantaloupe next. Its transaction reports can be saved as CSV files, which should work with spreadsheet upload. [Automatic delivery](https://help.vendsoft.com/en/articles/6946455-cantaloupe) needs an online server to send to, so it waits for logins and syncing.
  - Other payment systems can be added the same way, if they offer a connection or a file.
- Tickets out for video and redemption games.

## Ideas for future updates

Saved for later; none of these are planned for a version yet.

- Backups off the computer: pick a second place for the daily backup, like a OneDrive folder or a USB drive, so a lost or broken laptop doesn't take the records with it.
- Payout alerts: set a target for each machine, like one win every 15 plays, and flag any that pay out too much or too little.
- Best prizes: show which prizes get the most plays and make the most money, to help decide what to reorder.
- Automatic Amusement Connect reports: connect to an arcade's account and pull its reports in, with no downloading and uploading. This is optional: file import comes first and stays available.
  - Amusement Connect has a [reporting API](https://apidocs.amusementconnect.com/Reporting.html). For any dates, it gives each game's plays, revenue, commission, and tickets and prizes paid out.
  - It needs a key from Amusement Connect. Still to find out: how a customer gets one, and whether it costs anything.
  - The key is typed into the app and kept only on that computer, never in this repo.
  - Games are listed by name, machine name and asset ID, with no swiper number, so each one is matched to a machine in the app the first time.
- Staff accounts: employees record refills and wins, and the owner sees who did what. Needs logins and syncing first.
- Machine add-on: a small ESP32 board wired into a machine that talks to the app over Wi-Fi. Needs logins and syncing first. Suggested order, trying each step on one test machine first:
  1. Read the coin and prize counters by itself, so nobody has to type them in. It only listens and can't change how the machine plays.
     - The goal is one box that works on most machines, whatever the make: it reads the pulses on the coin-in line and the prize sensor line, and plays and wins show up in the app automatically.
     - Five wires, the same on every machine: coin, prize, card reader (Nayax), power and ground. Nobody has to know the machine's brand or what's inside.
     - A "learn" step at install: put in a coin, then set off the prize sensor, and the box works out what each signal looks like on that machine.
     - Power comes from the machine through a wide-range step-down, because machines run on different voltages.
     - Each box is linked to a person's account and to one machine, for example by scanning a QR code on it.
     - It keeps counting without Wi-Fi and sends the counts when it's back online.
     - A pulses-per-play setting for each machine, because one play can be several pulses.
     - The inputs are electrically isolated, so the box can't harm the machine and different voltages are safe.
     - The card reader wire tells card plays apart from cash. It only works if the reader sends pulses on its own wire. It won't work if the reader talks to the machine over MDB (a data connection), or shares the coin line. If it shares the coin line, card plays are counted as coins.
     - To check on a test machine: some coin or bill acceptors send data instead of simple pulses, and some machines have no prize sensor, so those would need one added.
  2. Add credits from the app.
  3. Restart the machine from the app.
  4. Change claw strength or win ratio. This depends on the brand of control board, and some may not allow it.
  - Things to sort out first: local rules on claw machine odds, locking down remote credits so nobody else can add them, safe wiring kept apart from mains power, and Wi-Fi at route stops.
- Paid subscriptions: people pay monthly or yearly to use the app, with size tiers based on how many machines they have. Needs logins and syncing first.
- Access codes: give someone full access without a subscription, by having them enter a code once they've logged in. Comes with subscriptions. Could include an optional end date, a limit on how many people can use a code, and a way to turn a code off.

## 1.4.0

- Machine serial numbers: an optional serial number box when adding or editing a machine, next to the swiper numbers, for places that don't use swipers. One per machine, shown on the machine's card. A machine with a serial number and no swiper shows the serial number instead of "No swiper #". Machines already in the app keep working with it blank.
- Add several machines at once: a "How many?" box when adding a machine, so 20 of the same claw machine is one action instead of 20. They share the type, price, location and spot, and get numbered names (Claw 1 to Claw 20) that can be changed later. Swiper and serial numbers differ per machine, so those are filled in as a list, one line per machine, or left blank for later.
- Reset several machines at once: tick the machines to reset, or pick Reset all. Reset all covers the location picked at the top, or every machine when All locations is picked. It gives the same choices as resetting one machine (keep the prizes inside, return them to storage, or write them off), and the "Are you sure?" check says how many machines will be reset.
- Prize locker boxes: for machines with the prize locker type, set the box numbers, pick a size for each box (small, medium or large), and pick what's inside. A small box holds one prize; medium and large boxes can hold one or several. The machine's card lists each box with its size and prizes and shows which boxes are empty.
- Profit per machine: money made minus the cost of the prizes won, on each machine's card for the same time periods as money made. If a prize that was won has no cost filled in, the card says so instead of showing a profit that's too high.
- Search and filters: find machines by name, spot, serial number or swiper number, and filter by type or to the ones that are out of order.
- Repair log: mark a machine as out of order, with a note and the date, and mark it fixed when it's working again. The machine's card shows when it's out of order, and each machine keeps its list of past repairs, which a reset doesn't clear.
- Updates from the public downloads repo: this repo is now private, so the app now looks for new versions in the-elite01/claw-and-order-downloads, which holds only the installers. The Mac download page and the README's download link moved there too. To publish this version:
  1. Put the release, with the same version tag and files, in both repos.
  2. Make this repo public for a while, so copies on 1.3.0 and older can find the update.
  3. Make it private again. Any copy that hasn't updated by then needs the new version installed by hand from the downloads repo.

## 1.3.0

- Multiple locations: pick a location at the top to see only its machines, storage, stats and activity, or pick All locations to see everything with machines grouped by location. Add, rename and delete locations, and move stock between them. Existing data goes into "Main location".
- Reset a machine for a new month or a new prize: plays, money made and wins go back to 0. You can also return the prizes inside to storage or write them off. Past numbers stay in the Activity log.
- "Are you sure?" check before pulling prizes, recording wins, saving a count that removes prizes, resetting, and deleting.
- Low-storage warnings at one location only count products that location stocks.
- The installer refreshes Windows' icon cache, so the new icon shows right away.
- Mac version: one .dmg for Intel and Apple chips. It isn't signed with an Apple Developer account, so Macs warn the first time it opens (steps in the README). When there's an update, the app tells you and opens the download page.
- Linux and Chromebook version: .deb files for Intel/AMD and ARM, with updates from inside the app.

## 1.2.0

- Renamed to Claw & Order, with a new icon. Updates 1.1.0 in place and keeps all data.
- Machine types: single crane, giant crane, prize locker, video game, other.
- Swiper numbers per machine. Machines with several swipers or player spots (like a 4-player Chibi) show every swiper on one line with its plays.
- Price per play, Record plays (per swiper), and money made.
- Each machine card shows plays, money made and wins for today, this week and all time, plus plays per win.
- Header shows money made and wins this week.

## 1.1.0

- Checks GitHub Releases for updates on launch and from Help > Check for updates.

## 1.0.0

- Products with storage counts, machines with what's loaded, wins, machine counts and an activity log.
- Data saved on the PC with daily backups; back up and restore from the File menu.
