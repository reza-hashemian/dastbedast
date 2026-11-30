(function () {
  'use strict';

  // ------------------------------------------------------------------ bridge to the core
  // Inside the desktop app commands go through Tauri; in a browser they go to the local daemon.
  var T = window.__TAURI__;
  var TOKEN = location.hash.slice(1);
  // On Android the shell also offers a few things only the system can do: opening a file, asking for storage access.
  var A = window.DbdAndroid;

  function call(cmd, args) {
    args = args || {};
    if (T) return T.core.invoke('call', { cmd: cmd, args: args });
    return fetch('/api/call', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-dbd-token': TOKEN },
      body: JSON.stringify({ cmd: cmd, args: args })
    }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) throw new Error(j.error);
      return j.data;
    });
  }

  function listen(handler) {
    if (T) { T.event.listen('core', function (e) { handler(e.payload); }); return; }
    var es = new EventSource('/api/events?t=' + encodeURIComponent(TOKEN));
    es.onmessage = function (e) { handler(JSON.parse(e.data)); };
    // After a reconnect the page may have missed events.
    es.onopen = function () { handler({ type: 'changed' }); };
  }

  // ------------------------------------------------------------------ languages
  // Every text of the UI: [Persian, English]. {0}, {1} are filled in by t().
  var L = {
    brand: ['دست‌به‌دست', 'DastBeDast'],
    other_lang: ['English', 'فارسی'],
    settings_title: ['تنظیمات این دستگاه', 'Settings of this device'],
    networks: ['شبکه‌ها', 'Networks'],
    newconn: ['اتصال جدید', 'New connection'],
    newconn_btn: ['+ اتصال جدید', '+ New connection'],
    devices: ['دستگاه‌ها', 'Devices'],
    transfers: ['انتقال‌ها', 'Transfers'],
    clear_done: ['پاک‌کردن تمام‌شده‌ها', 'Clear finished'],
    accept_here: ['پذیرش فایل روی این دستگاه', 'Accepting files on this device'],
    accept_mode: ['حالت پذیرش', 'Accept mode'],
    mode_ask: ['با تأیید', 'Ask first'],
    mode_auto: ['بدون تأیید', 'Without asking'],
    mode_default: ['پیش‌فرض', 'Default'],
    inbox: ['صندوق دریافت', 'Inbox'],
    folder_colon: ['پوشه:', 'Folder:'],
    close: ['بستن', 'Close'],
    nearby: ['دستگاه‌های نزدیک', 'Nearby devices'],
    scan: ['جست‌وجوی شبکه', 'Scan the network'],
    scanning: ['در حال جست‌وجو…', 'Scanning…'],
    scan_hint: ['برای شبکه‌هایی که کشف خودکار را می‌بندند.', 'For networks that block automatic discovery.'],
    scan_found: ['{0} دستگاه پیدا شد', '{0} device(s) found'],
    scan_none: ['دستگاهی پیدا نشد', 'No device found'],
    by_addr: ['با آدرس', 'By address'],
    addr_ph: ['192.168.1.20 یا home.example.com', '192.168.1.20 or home.example.com'],
    address: ['آدرس', 'Address'],
    port: ['پورت', 'Port'],
    connect: ['وصل شو', 'Connect'],
    static_check: ['این آدرس ثابت است؛ از هر شبکه‌ای به آن وصل شو', 'This address is static; connect to it from any network'],
    guest: ['آیفون و مرورگر', 'iPhone and browser'],
    phone_btn: ['نصب روی آیفون', 'Install on iPhone'],
    phone_title: ['نصب روی آیفون', 'Install on iPhone'],
    phone_intro: ['آیفون برنامهٔ جدا ندارد؛ از راه همین دستگاه کار می‌کند. به همین دستگاه فایل می‌فرستد و می‌گیرد و میز مشترک را می‌بیند.',
      'The iPhone has no separate app; it works through this device. It sends files to this device, takes files from it, and sees the shared board.'],
    phone_steps: [['آیفون را به همین شبکهٔ وای‌فای وصل کن.', 'با دوربین آیفون این کد را اسکن کن تا صفحه در Safari باز شود.', 'در Safari دکمهٔ Share را بزن و «Add to Home Screen» را انتخاب کن.'],
      ['Connect the iPhone to this same Wi-Fi network.', 'Scan this code with the iPhone camera; the page opens in Safari.', 'In Safari tap Share and choose “Add to Home Screen”.']],
    phone_note: ['تا وقتی این برنامه باز و این لینک روشن است کار می‌کند. اگر آی‌پی این دستگاه عوض شود، باید دوباره اسکن و نصب کنی.',
      'It works while this app is open and this link is on. If this device’s IP address changes, scan and add it again.'],
    phone_card: ['آیفون / مرورگر', 'iPhone / browser'],
    phone_via: ['از راه لینک', 'through the link'],
    phone_out: ['{0} فایل گذاشته شده', '{0} file(s) put out'],
    take_back: ['پس بگیر', 'Take back'],
    phone_reset: ['لینک جدید', 'New link'],
    phone_starting: ['در حال روشن‌کردن…', 'Turning on…'],
    remote_btn: ['کنترل', 'Remote'],
    remote_title: ['کنترل «{0}»', 'Control “{0}”'],
    remote_away: ['این دستگاه الان وصل نیست', 'This device is not connected right now'],
    rt_slides: ['ارائه', 'Slides'],
    rt_media: ['موسیقی', 'Music'],
    rt_pointer: ['ماوس', 'Pointer'],
    rt_laser: ['لیزر', 'Laser'],
    conn_type: ['نوع اتصال', 'Connection type'],
    via_net: ['شبکه', 'Network'],
    via_bt: ['بلوتوث', 'Bluetooth'],
    bt_state: ['از راه بلوتوث', 'over Bluetooth'],
    bt_turn_on: ['روشن‌کردن بلوتوث در برنامه', 'Turn on Bluetooth in the app'],
    bt_turn_off: ['خاموش‌کردن بلوتوث در برنامه', 'Turn off Bluetooth in the app'],
    bt_starting: ['در حال روشن‌کردن…', 'Turning on…'],
    bt_connecting: ['در حال اتصال…', 'Connecting…'],
    bt_steps: [['دو دستگاه را در تنظیمات بلوتوث خود سیستم با هم جفت کن.', 'برنامه را روی هر دو باز کن و بلوتوث را داخل برنامهٔ هر دو روشن کن.', 'روی دستگاه دیگر هم «اتصال جدید» را باز بگذار، بعد از فهرست زیر انتخابش کن.'],
      ['Pair the two devices in the Bluetooth settings of the system.', 'Open the app on both and turn Bluetooth on in both.', 'Keep “New connection” open on the other device too, then choose it below.']],
    bt_peer_hint: ['بلوتوث باید داخل برنامهٔ هر دو دستگاه روشن باشد. سرعت بلوتوث خیلی کمتر از شبکه است؛ برای کنترل، کلیپ‌بورد و فایل‌های کوچک خوب است.',
      'Bluetooth must be on in the app of both devices. It is much slower than a network; good for the remote, the clipboard and small files.'],
    bt_choose: ['این دستگاه در فهرست بلوتوث سیستم کدام است؟', 'Which device in the system’s Bluetooth list is this?'],
    bt_none: ['هیچ دستگاهی در بلوتوث سیستم جفت نشده است.', 'No device is paired in the system’s Bluetooth.'],
    bt_list: ['نوسازی فهرست', 'Refresh the list'],
    bt_settings: ['تنظیمات بلوتوث گوشی', 'Phone’s Bluetooth settings'],
    bt_unsupported: ['بلوتوث روی این دستگاه پشتیبانی نمی‌شود (فعلاً ویندوز، لینوکس و اندروید).', 'Bluetooth is not supported on this device (Windows, Linux and Android for now).'],
    bt_err_none: ['این گوشی بلوتوث ندارد', 'This phone has no Bluetooth'],
    bt_err_off: ['بلوتوث گوشی خاموش است', 'The phone’s Bluetooth is off'],
    bt_err_denied: ['اجازهٔ بلوتوث داده نشد', 'Bluetooth permission was not given'],
    bt_err_failed: ['بلوتوث گوشی روشن نشد', 'The phone’s Bluetooth did not start'],
    rt_system: ['سیستم', 'System'],
    r_laser: ['گوشی را مثل لیزر در دست بگیر، لبهٔ بالایش رو به پرده. انگشتت را روی کادر نگه دار و گوشی را بچرخان؛ کشیدن انگشت هم نقطه را جابه‌جا می‌کند.',
      'Hold the phone like a laser, its top edge towards the screen. Keep a finger on the box and turn the phone; dragging your finger moves the dot too.'],
    r_turn_x: ['چرخاندن گوشی به چپ و راست: نقطه به چپ و راست می‌رود', 'Turn the phone left or right: the dot goes left or right'],
    r_turn_y: ['بالا و پایین بردن لبهٔ بالای گوشی: نقطه بالا و پایین می‌رود', 'Raise or lower the top edge: the dot goes up or down'],
    r_turn_c: ['انگشت را بردار و دوباره بگذار: نقطه به وسط برمی‌گردد', 'Lift your finger and put it back: the dot returns to the middle'],
    r_speed: ['سرعت نقطه', 'Speed of the dot'],
    r_speed_0: ['آرام', 'Slow'], r_speed_1: ['معمولی', 'Normal'], r_speed_2: ['تند', 'Fast'],
    r_laser_drag: ['انگشتت را روی کادر بکش تا نقطهٔ قرمز روی آن دستگاه حرکت کند.', 'Drag your finger in the box to move the red dot on that device.'],
    r_lock: ['قفل صفحه', 'Lock'],
    r_screen_off: ['خاموشی نمایشگر', 'Screen off'],
    r_sleep: ['خواب', 'Sleep'],
    r_sys_hint: ['نمایشگر با حرکت ماوس یا زدن یک کلید دوباره روشن می‌شود. در حالت خواب، ارتباط با آن دستگاه قطع می‌شود.',
      'The screen comes back with a mouse movement or a key. While asleep, the device is out of reach.'],
    r_preview: ['نمایش صفحهٔ آن دستگاه', 'Show its screen'],
    r_preview_off: ['پنهان کردن صفحه', 'Hide its screen'],
    clip: ['کلیپ‌بورد', 'Clipboard'],
    clip_push: ['فرستادن کلیپ‌بوردِ اینجا', 'Send this clipboard'],
    clip_pull: ['گرفتن کلیپ‌بوردِ آنجا', 'Take its clipboard'],
    clip_pushed: ['کلیپ‌بورد فرستاده شد', 'Clipboard sent'],
    clip_pulled: ['کلیپ‌بورد آن دستگاه اینجا آمد', 'Its clipboard is now here'],
    clip_hint: ['متنی که کپی کرده‌ای را به آن دستگاه بفرست تا آنجا Paste کنی، یا برعکس.', 'Send what you copied to that device to paste it there, or the other way round.'],
    photo: ['عکس', 'Photo'],
    photo_sent: ['عکس فرستاده شد', 'Photo sent'],
    r_prev: ['قبلی', 'Previous'],
    r_next: ['بعدی', 'Next'],
    r_start: ['شروع ارائه', 'Start show'],
    r_stop: ['پایان ارائه', 'End show'],
    r_black: ['صفحهٔ سیاه', 'Black screen'],
    r_up: ['بالا', 'Up'],
    r_down: ['پایین', 'Down'],
    r_first: ['اولین', 'First'],
    r_last: ['آخرین', 'Last'],
    r_play: ['پخش / مکث', 'Play / pause'],
    r_tnext: ['بعدی', 'Next'],
    r_tprev: ['قبلی', 'Previous'],
    r_volup: ['بلندتر', 'Louder'],
    r_voldown: ['آهسته‌تر', 'Quieter'],
    r_mute: ['بی‌صدا', 'Mute'],
    r_space: ['فاصله', 'Space'],
    r_space_hint: ['پخش و مکث در یوتیوب و پخش‌کننده‌های ویدیو', 'Play and pause in YouTube and video players'],
    r_click: ['کلیک', 'Click'],
    r_rclick: ['کلیک راست', 'Right click'],
    r_pad: ['انگشت بکش تا نشانگر حرکت کند. یک ضربه کلیک است و کشیدن با دو انگشت اسکرول.', 'Drag to move the pointer. A tap clicks; drag with two fingers to scroll.'],
    r_hint_slides: ['پنجرهٔ اسلاید یا PDF باید روی آن دستگاه جلو باشد.', 'The slides or PDF window must be in front on that device.'],
    r_hint_keys: ['دکمه‌های صدای گوشی هم کار می‌کنند: در ارائه اسلاید را جابه‌جا می‌کنند و در موسیقی صدا را.', 'The phone’s volume buttons work too: they move the slides, or change the volume on the Music tab.'],
    paths_hint: ['در حالت مرورگر پنجرهٔ انتخاب فایل در دسترس نیست. مسیر کامل هر فایل یا پوشه را در یک خط بنویس.',
      'The file picker is not available in browser mode. Write the full path of each file or folder on its own line.'],
    paths_files: ['مسیر فایل‌ها', 'File paths'],
    paths_folder: ['مسیر پوشه', 'Folder path'],
    ok: ['تأیید', 'OK'],
    sure: ['مطمئنی؟', 'Sure?'],
    saved: ['ذخیره شد', 'Saved'],
    save: ['ذخیره', 'Save'],
    file: ['فایل', 'File'],
    folder: ['پوشه', 'Folder'],
    n_files: ['{0} فایل', '{0} files'],
    n_devices: ['{0} دستگاه', '{0} device(s)'],
    units: [['بایت', 'کیلوبایت', 'مگابایت', 'گیگابایت', 'ترابایت'], ['B', 'KB', 'MB', 'GB', 'TB']],
    per_sec: ['{0} بر ثانیه', '{0}/s'],
    just_now: ['همین الان', 'just now'],
    min_ago: ['{0} دقیقه پیش', '{0} min ago'],
    hour_ago: ['{0} ساعت پیش', '{0} h ago'],
    day_ago: ['{0} روز پیش', '{0} d ago'],
    sec_left: ['{0} ثانیه مانده', '{0} s left'],
    min_left: ['{0} دقیقه مانده', '{0} min left'],
    hour_left: ['{0} ساعت مانده', '{0} h left'],
    of: ['{0} از {1}', '{0} of {1}'],
    kind_linux: ['لینوکس', 'Linux'], kind_windows: ['ویندوز', 'Windows'], kind_android: ['اندروید', 'Android'], kind_macos: ['مک', 'macOS'],

    no_net: ['به هیچ شبکه‌ای وصل نیستی', 'Not connected to any network'],
    net_known: ['{0} · خودکار شناخته شد', '{0} · recognised'],
    net_unknown: ['شبکهٔ ناشناس', 'Unknown network'],
    net_save_it: ['ذخیره‌اش کن', 'Save it'],
    here_now: ['الان اینجایی', 'you are here'],
    nets_empty: ['هنوز شبکه‌ای ذخیره نشده. با اولین جفت‌سازی، شبکهٔ فعلی خودکار ذخیره می‌شود.', 'No saved network yet. The current network is saved automatically with your first pairing.'],
    devs_empty: ['هنوز دستگاهی جفت نشده. روی هر دو دستگاه «اتصال جدید» را بزن.', 'No paired device yet. Press “New connection” on both devices.'],
    connected: ['وصل', 'Connected'],
    unreachable: ['در دسترس نیست', 'Not reachable'],
    not_here: ['در این شبکه نیست', 'Not on this network'],
    send_to: ['فرستادن فایل به این دستگاه', 'Send files to this device'],
    settings_of: ['تنظیمات {0}', 'Settings of {0}'],

    to_peer: ['به «{0}»', 'to “{0}”'],
    from_peer: ['از «{0}»', 'from “{0}”'],
    st_connecting: ['در حال اتصال', 'connecting'],
    st_asking: ['منتظر تأیید گیرنده', 'waiting for the receiver to accept'],
    st_waiting: ['قطع شد؛ با برگشتن دستگاه خودکار ادامه پیدا می‌کند', 'interrupted; continues by itself when the device is back'],
    transfers_empty: ['برای فرستادن، روی یک دستگاهِ وصل بزن.', 'To send, press a connected device.'],
    cancel: ['لغو', 'Cancel'],
    remove_row: ['برداشتن از فهرست', 'Remove from the list'],
    sent: ['فرستاده شد', 'Sent'], arrived: ['رسید', 'Received'], rejected: ['رد شد', 'Declined'], cancelled: ['لغو شد', 'Cancelled'], failed: ['ناموفق', 'Failed'],

    hint_auto: ['فایل دستگاه‌های جفت‌شده بدون پرسش وارد صندوق می‌شود.', 'Files from paired devices go into the inbox without asking.'],
    hint_auto_max: ['فایل دستگاه‌های جفت‌شده تا {0} بدون پرسش وارد صندوق می‌شود.', 'Files from paired devices up to {0} go into the inbox without asking.'],
    hint_ask: ['قبل از دریافت هر فایل از تو پرسیده می‌شود.', 'You are asked before every file is received.'],
    hint_net: ['در این شبکه: {0}.', 'On this network: {0}.'],
    offer_one: ['<b>{0}</b> می‌خواهد «{1}» را بفرستد ({2}).', '<b>{0}</b> wants to send “{1}” ({2}).'],
    accept: ['قبول', 'Accept'], decline: ['رد', 'Decline'],
    missing: ['فایل دیگر سر جایش نیست', 'The file is no longer there'],
    from: ['از {0}', 'from {0}'],
    kept: ['نگه داشته شد', 'kept'],
    keep: ['نگه دار', 'Keep'], open: ['باز کن', 'Open'], del: ['حذف', 'Delete'], unlist: ['حذف از فهرست', 'Remove from list'], show_folder: ['نمایش پوشه', 'Show folder'],
    inbox_empty: ['صندوق خالی است. فایل‌های رسیده اینجا می‌نشینند تا تصمیم بگیری.', 'The inbox is empty. Received files wait here until you decide.'],

    board: ['میز مشترک', 'Shared board'],
    board_ph: ['متن یا لینک برای همهٔ دستگاه‌ها…', 'Text or a link for all your devices…'],
    put: ['بگذار', 'Put'],
    board_empty: ['میز خالی است. هر چه اینجا بگذاری روی همهٔ دستگاه‌هایت دیده می‌شود.', 'The board is empty. Whatever you put here shows up on all your devices.'],
    this_device: ['این دستگاه', 'this device'],
    b_own: ['از همین‌جا در دسترس بقیه است', 'available to the others from here'],
    b_here: ['روی این دستگاه هست', 'on this device'],
    b_fetching: ['در حال دریافت…', 'fetching…'],
    b_sources: ['آماده روی {0}', 'available from {0}'],
    b_nosource: ['فعلاً هیچ دستگاهِ وصلی آن را ندارد', 'no connected device has it right now'],
    get: ['بگیر', 'Get'], copy: ['کپی', 'Copy'], copied: ['کپی شد', 'Copied'], take_off: ['بردار', 'Take off'],
    board_got: ['«{0}» از میز مشترک گرفته شد', '“{0}” was fetched from the shared board'],
    drop_hint: ['فایل را روی یکی از دستگاه‌ها یا روی میز مشترک رها کن', 'Drop the file on a device or on the shared board'],

    pair_with: ['جفت‌سازی با «{0}»', 'Pairing with “{0}”'],
    pair_hint: ['این کد را با کدی که روی دستگاه دیگر می‌بینی مقایسه کن. فقط اگر یکی بودند تأیید کن.', 'Compare this code with the one on the other device. Confirm only if they are the same.'],
    pair_wait: ['منتظر تأیید روی دستگاه دیگر…', 'Waiting for confirmation on the other device…'],
    pair_no: ['یکی نیست، رد کن', 'Not the same, reject'],
    pair_yes: ['یکی است، جفت کن', 'Same, pair'],
    pair_btn: ['جفت کن', 'Pair'],
    new_status: ['تا وقتی این پنجره باز است، دستگاه‌های دیگر می‌توانند به این دستگاه درخواست جفت‌شدن بفرستند.', 'While this window is open, other devices can ask to pair with this one.'],
    nearby_empty: ['دستگاهی دیده نمی‌شود. روی دستگاه دیگر هم «اتصال جدید» را باز کن.', 'No device in sight. Open “New connection” on the other device too.'],
    static_hint: ['آدرس این دستگاه: {0}. برای اتصال از بیرون، پورت TCP {1} را روی روتر به این دستگاه فوروارد کن و روی دستگاه دیگر، آی‌پی ثابتِ اینترنتت را با تیک بالا وارد کن.',
      'This device’s address: {0}. To connect from outside, forward TCP port {1} on your router to this device, and on the other device enter your static internet IP with the box above ticked.'],
    guest_on: ['روشن کن', 'Turn on'], guest_off: ['خاموش کن', 'Turn off'],
    guest_hint: ['دستگاهی که برنامه را ندارد با یک لینک در مرورگر فایل می‌فرستد و می‌گیرد.', 'A device without the app sends and receives files through a link in its browser.'],
    guest_warn: ['هر کس این لینک را روی همین شبکه داشته باشد می‌تواند به صندوق تو فایل بفرستد.', 'Anyone on this network who has this link can send files to your inbox.'],
    guest_shared: ['برای مهمان گذاشته‌ای: {0}', 'Put out for the guest: {0}'],
    guest_share: ['گذاشتن فایل برای مهمان', 'Put out a file for the guest'],
    enter_addr: ['آدرس را وارد کن', 'Enter the address'],

    net_deleted: ['شبکهٔ حذف‌شده', 'a removed network'],
    connected_from: ['وصل از {0}', 'connected from {0}'],
    ident: ['شناسه', 'ID'],
    accept_from_peer: ['پذیرش فایل از این دستگاه', 'Accepting files from this device'],
    addresses: ['آدرس‌ها', 'Addresses'],
    in_net: ['در {0}', 'on {0}'],
    static_any: ['ثابت؛ از هر شبکه', 'static; from any network'],
    no_addrs: ['آدرسی ذخیره نشده. این دستگاه فقط وقتی دیده می‌شود که خودش به تو وصل شود.', 'No saved address. This device is seen only when it connects to you.'],
    addr_or_domain: ['آدرس یا دامنه', 'Address or domain'],
    add: ['افزودن', 'Add'],
    static_try: ['آدرس ثابت است؛ از هر شبکه‌ای امتحانش کن', 'The address is static; try it from any network'],
    unpair: ['حذف این اتصال', 'Remove this connection'],
    net_save_title: ['ذخیرهٔ این شبکه', 'Save this network'],
    network: ['شبکه', 'Network'],
    name: ['اسم', 'Name'],
    net_name_ph: ['مثلاً خانه', 'e.g. Home'],
    net_save_hint: ['دفعهٔ بعد که به این شبکه وصل شوی خودکار شناخته می‌شود و دستگاه‌هایت پیدا می‌شوند.', 'Next time you join this network it is recognised and your devices are found.'],
    accept_in_net: ['پذیرش فایل در این شبکه', 'Accepting files on this network'],
    forget: ['فراموش کن', 'Forget'],
    set_name: ['اسم دستگاه', 'Device name'],
    set_inbox: ['صندوق دریافت', 'Inbox folder'],
    set_keep: ['پوشهٔ «نگه دار»', '“Keep” folder'],
    set_board: ['پوشهٔ فایل‌های میز مشترک', 'Folder for shared-board files'],
    set_max: ['سقف پذیرش بدون تأیید، به گیگابایت (۰ یعنی بدون سقف)', 'Largest transfer accepted without asking, in GB (0 = no limit)'],
    set_port: ['پورت (بعد از اجرای دوبارهٔ برنامه اعمال می‌شود)', 'Port (applies after the app restarts)'],
    set_always: ['این دستگاه همیشه روشن است', 'This device is always on'],
    set_remote: ['دستگاه‌های جفت‌شده بتوانند این دستگاه را از راه دور کنترل کنند', 'Paired devices may use this device as a remote'],
    set_remote_hint: ['برای ورق‌زدن اسلاید، موسیقی، ماوس و لیزر، دیدن صفحه، گرفتن کلیپ‌بورد و قفل یا خواب کردن این دستگاه از روی گوشی. فقط چند کلید مشخص زده می‌شود؛ تایپ ممکن نیست.',
      'To turn slides, play music, move the pointer and the laser, see the screen, take the clipboard, and lock or sleep this device from a phone. Only a fixed set of keys can be pressed; nothing can be typed.'],
    set_always_hint: ['هر چه روی میز مشترک گذاشته شود خودکار اینجا هم ذخیره می‌شود، تا وقتی دستگاهِ صاحبش خاموش است بقیه از اینجا بگیرند.',
      'Everything put on the shared board is also stored here automatically, so the others can get it from here while its owner is off.'],
    cur_addr: ['آدرس فعلی:', 'Current address:'],
    no_core: ['به هستهٔ برنامه وصل نشد: {0}', 'Could not reach the app core: {0}'],
    choose: ['انتخاب', 'Choose'],
    dir_title: ['انتخاب پوشه', 'Choose a folder'],
    dir_ok: ['همین پوشه', 'Use this folder'],
    dir_up: ['پوشهٔ بالاتر', 'Up one level'],
    dir_empty: ['پوشه‌ای داخل این پوشه نیست.', 'No folders in here.'],
    dir_new: ['پوشهٔ جدید', 'New folder'],
    dir_new_ph: ['اسم پوشهٔ جدید', 'Name of the new folder'],
    all_files_hint: ['برای دیدن و انتخاب هر پوشه‌ای از حافظهٔ گوشی، برنامه به «دسترسی به همهٔ فایل‌ها» نیاز دارد. بدون آن فقط پوشهٔ Download در دسترس است.',
      'To see and choose any folder on the phone, the app needs “All files access”. Without it only the Download folder is available.'],
    all_files_btn: ['دادن دسترسی', 'Grant access'],
    store_hint: ['فایل‌های دریافتی الان داخل خودِ برنامه می‌مانند و در فایل‌منیجر گوشی دیده نمی‌شوند.', 'Received files currently stay inside the app and do not show in the phone’s file manager.'],
    store_btn: ['ذخیره در پوشهٔ Download', 'Save to the Download folder'],
    store_done: ['فایل‌ها از این به بعد در Download/DastBeDast ذخیره می‌شوند', 'Files are now saved in Download/DastBeDast'],
    store_denied: ['بدون این دسترسی نمی‌شود در حافظهٔ گوشی ذخیره کرد', 'Without this access nothing can be saved to the phone’s storage'],
    cant_open: ['برنامه‌ای برای باز کردن این پیدا نشد: {0}', 'No app could open this: {0}'],
    share_title: ['به کجا فرستاده شود؟', 'Where should it go?'],
    share_none: ['دستگاهِ وصلی نیست. می‌توانی روی میز مشترک بگذاری تا بعداً بگیرند.', 'No device is connected. You can put it on the shared board for them to get later.'],
    share_text: ['متن آمادهٔ گذاشتن روی میز مشترک است', 'The text is ready to put on the shared board'],
    ev_received: ['«{0}» از {1} رسید', '“{0}” arrived from {1}'],
    ev_incoming: ['{0} می‌خواهد فایل بفرستد', '{0} wants to send files']
  };
  var lang = 'fa', langApplied = false;
  function t(key) {
    var s = (L[key] || [key, key])[lang === 'en' ? 1 : 0], a = arguments;
    return typeof s !== 'string' ? s : s.replace(/\{(\d)\}/g, function (_, i) { return a[+i + 1]; });
  }
  function applyLang() {
    var root = document.documentElement;
    root.lang = lang; root.dir = lang === 'en' ? 'ltr' : 'rtl';
    document.title = t('brand');
    [['data-t', 'textContent'], ['data-t-ph', 'placeholder'], ['data-t-title', 'title'], ['data-t-aria', 'aria-label']].forEach(function (m) {
      Array.prototype.forEach.call(document.querySelectorAll('[' + m[0] + ']'), function (el) {
        var v = t(el.getAttribute(m[0]));
        if (m[1] === 'textContent') el.textContent = v; else el.setAttribute(m[1], v);
      });
    });
    $('lang').textContent = t('other_lang');
    try { if (T && T.window) T.window.getCurrentWindow().setTitle(t('brand')); } catch (e) { /* the page title is enough */ }
  }

  // ------------------------------------------------------------------ helpers
  var S = null;
  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(n) { return lang === 'en' ? String(n) : String(n).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  // Joins the parts of a status line. Each part is isolated, so a Latin name inside Persian text cannot reorder its neighbours.
  function dots(parts) { return parts.filter(Boolean).map(function (p) { return '<bdi>' + p + '</bdi>'; }).join(' · '); }
  function ltr(s) { return '<bdi class="ltr">' + esc(s) + '</bdi>'; }
  function size(n) {
    var u = t('units'), i = 0;
    while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
    return num(i ? n.toFixed(n < 10 ? 1 : 0) : n) + ' ' + u[i];
  }
  function ago(ts) {
    var s = Math.max(0, Date.now() / 1000 - ts);
    if (s < 60) return t('just_now');
    if (s < 3600) return t('min_ago', num(Math.floor(s / 60)));
    if (s < 86400) return t('hour_ago', num(Math.floor(s / 3600)));
    return t('day_ago', num(Math.floor(s / 86400)));
  }
  function eta(x) {
    if (!x.speed || x.done >= x.total) return '';
    var s = (x.total - x.done) / x.speed;
    if (s < 60) return t('sec_left', num(Math.ceil(s)));
    if (s < 3600) return t('min_left', num(Math.ceil(s / 60)));
    return t('hour_left', num((s / 3600).toFixed(1)));
  }
  function toast(msg, kind) {
    var el = document.createElement('div');
    el.className = 'toast' + (kind === 'err' ? ' err' : '');
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, kind === 'err' ? 6000 : 3500);
  }
  function run(promise) { return Promise.resolve(promise).catch(function (e) { toast(e && e.message ? e.message : String(e), 'err'); }); }
  function mode(m) { return t('mode_' + m); }
  function kind(k) { return L['kind_' + k] ? t('kind_' + k) : esc(k); }
  function sep() { return lang === 'en' ? ', ' : '، '; }
  function isLink(s) { return /^https?:\/\/\S+$/.test(s); }
  function xBtn() { return '<button class="x" value="close" aria-label="' + esc(t('close')) + '">×</button>'; }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).catch(function () { legacyCopy(text); });
    legacyCopy(text);
    return Promise.resolve();
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } finally { ta.remove(); }
  }

  var ICON = {
    laptop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/></svg>',
    desktop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></svg>'
  };
  function icon(k) { return ICON[k === 'android' ? 'phone' : k === 'windows' ? 'desktop' : 'laptop']; }

  // ------------------------------------------------------------------ rendering
  function renderBar() {
    var n = S.network, chip = $('netchip');
    if (!n) {
      chip.className = 'netchip unknown';
      chip.innerHTML = '<span class="dot"></span>' + esc(t('no_net'));
    } else if (n.saved) {
      chip.className = 'netchip';
      chip.innerHTML = '<span class="dot on"></span>' + esc(t('net_known', n.name));
    } else {
      chip.className = 'netchip unknown';
      chip.innerHTML = '<span class="dot warn"></span>' + esc(t('net_unknown')) + ' <button class="link" type="button" data-act="save-net">' + esc(t('net_save_it')) + '</button>';
    }
    $('me').textContent = S.me.name;
  }

  function renderNets() {
    $('nets').innerHTML = S.networks.length ? S.networks.map(function (n) {
      return '<button type="button" class="net' + (n.current ? ' current' : '') + '" data-act="net" data-id="' + esc(n.id) + '"><b>' + esc(n.name) + '</b><span>' +
        esc(t('n_devices', num(n.devices))) + (n.current ? ' · ' + esc(t('here_now')) : '') + '</span></button>';
    }).join('') : '<p class="hint">' + esc(t('nets_empty')) + '</p>';
  }

  function renderDevs() {
    // A phone that works through the browser link is shown like a device: files put on its card wait for it to download.
    var g = S.me.kind !== 'android' && S.guest, phone = '';
    if (g) {
      phone = '<div class="dev" data-guest="1"><button type="button" class="dev-main" data-act="guest-share">' + ICON.phone +
        '<b>' + esc(t('phone_card')) + '</b><span class="st"><span class="dot on"></span><span>' + esc(g.shared.length ? t('phone_out', num(g.shared.length)) : t('phone_via')) + '</span></span></button>' +
        '<div class="dev-acts"><button type="button" data-act="guest-share">' + esc(t('file')) + '</button>' +
        '<button type="button" data-act="guest-clear"' + (g.shared.length ? '' : ' disabled') + '>' + esc(t('take_back')) + '</button>' +
        '<button type="button" class="more" data-act="phone" aria-label="' + esc(t('phone_title')) + '">⋯</button></div></div>';
    }
    if (!S.peers.length && !g) {
      $('devs').innerHTML = '<p class="empty" style="grid-column:1/-1">' + esc(t('devs_empty')) + '</p>';
      return;
    }
    $('devs').innerHTML = phone + S.peers.map(function (p) {
      var st = p.online ? esc(t('connected')) + ' · ' + (p.link === 'bt' ? esc(t('bt_state')) : ltr((p.addr || '').replace(/:\d+$/, ''))) : esc(t(p.here ? 'unreachable' : 'not_here'));
      var dis = p.online ? '' : ' disabled';
      var id = esc(p.id);
      return '<div class="dev' + (p.online ? '' : ' away') + '" data-peer="' + id + '">' +
        '<button type="button" class="dev-main" data-act="send-files" data-id="' + id + '"' + dis + ' title="' + esc(t('send_to')) + '">' + icon(p.kind) +
        '<b>' + esc(p.name) + '</b><span class="st"><span class="dot' + (p.online ? ' on' : '') + '"></span><span>' + st + '</span></span></button>' +
        '<div class="dev-acts"><button type="button" data-act="send-files" data-id="' + id + '"' + dis + '>' + esc(t('file')) + '</button>' +
        '<button type="button" data-act="send-folder" data-id="' + id + '"' + dis + '>' + esc(t('folder')) + '</button>' +
        (p.kind === 'android' ? '' : '<button type="button" data-act="remote" data-id="' + id + '"' + dis + '>' + esc(t('remote_btn')) + '</button>') +
        (A && A.takePhoto ? '<button type="button" data-act="photo" data-id="' + id + '"' + dis + '>' + esc(t('photo')) + '</button>' : '') +
        '<button type="button" class="more" data-act="peer" data-id="' + id + '" aria-label="' + esc(t('settings_of', p.name)) + '">⋯</button></div></div>';
    }).join('');
  }

  function renderBoard() {
    $('board').innerHTML = S.board.length ? S.board.map(function (b) {
      var id = esc(b.id), who = [esc(t('from', b.mine ? t('this_device') : b.from)), esc(ago(b.at))];
      var off = '<button type="button" class="btn del" data-act="board-remove" data-confirm="1" data-id="' + id + '">' + esc(t('take_off')) + '</button>';
      if (b.kind === 'text') {
        var link = isLink(b.text);
        return '<div class="row"><span class="nm txt' + (link ? ' link' : '') + '" dir="auto">' + esc(b.text) + '</span><span class="meta">' + dots(who) + '</span><span class="act">' +
          '<button type="button" class="btn go" data-act="board-copy" data-id="' + id + '">' + esc(t('copy')) + '</button>' +
          (link ? '<button type="button" class="btn" data-act="board-link" data-id="' + id + '">' + esc(t('open')) + '</button>' : '') + off + '</span></div>';
      }
      var status = b.state === 'fetching' ? t('b_fetching')
        : b.state === 'away' ? (b.sources.length ? t('b_sources', b.sources.join(sep())) : t('b_nosource'))
        : b.own ? t('b_own') : b.kept ? t('kept') : t('b_here');
      var act = b.state === 'away' ? '<button type="button" class="btn go" data-act="board-get" data-id="' + id + '"' + (b.sources.length ? '' : ' disabled') + '>' + esc(t('get')) + '</button>'
        : b.state === 'fetching' ? ''
        : '<button type="button" class="btn" data-act="board-open" data-id="' + id + '">' + esc(t('open')) + '</button>' +
          (b.own || b.kept ? '<button type="button" class="btn" data-act="board-open" data-folder="1" data-id="' + id + '">' + esc(t('show_folder')) + '</button>'
            : '<button type="button" class="btn go" data-act="board-keep" data-id="' + id + '">' + esc(t('keep')) + '</button>');
      var real = b.state === 'here' && !/^dbd-file:/.test(b.path || '');
      var nm = real ? '<button type="button" class="nm open" data-act="board-open" data-id="' + id + '">' + esc(b.name) + '</button>' : '<span class="nm">' + esc(b.name) + '</span>';
      if (b.state === 'here' && !real) act = '';
      return '<div class="row">' + nm + '<span class="meta">' + dots([size(b.size), b.files > 1 && esc(t('n_files', num(b.files)))].concat(who, esc(status))) + '</span><span class="act">' + act + off + '</span></div>';
    }).join('') : '<p class="hint">' + esc(t('board_empty')) + '</p>';
  }

  var RUNNING = { connecting: 1, asking: 1, active: 1, waiting: 1 };
  function transferMeta(x) {
    var who = esc(t(x.outgoing ? 'to_peer' : 'from_peer', x.peer));
    var files = x.count > 1 && esc(t('n_files', num(x.count)));
    var part = esc(t('of', size(x.done), size(x.total)));
    switch (x.state) {
      case 'connecting': return dots([who, files, esc(t('st_connecting'))]);
      case 'asking': return dots([who, files, size(x.total), esc(t('st_asking'))]);
      case 'active': return dots([who, part, x.speed && esc(t('per_sec', size(x.speed))), x.speed && esc(eta(x))]);
      case 'waiting': return dots([who, part, esc(t('st_waiting'))]);
      case 'done': return dots([who, files, size(x.total), esc(ago(x.at))]);
      default: return dots([who, files, esc(x.error)]);
    }
  }
  function renderTransfers() {
    $('clear-transfers').hidden = !S.transfers.some(function (x) { return !RUNNING[x.state]; });
    if (!S.transfers.length) {
      $('transfers').innerHTML = '<p class="hint">' + esc(t('transfers_empty')) + '</p>';
      return;
    }
    $('transfers').innerHTML = S.transfers.map(function (x) {
      var pct = x.total ? Math.min(100, x.done / x.total * 100) : (x.state === 'done' ? 100 : 0);
      var act = RUNNING[x.state] ? '<button type="button" class="btn" data-act="cancel" data-id="' + esc(x.id) + '">' + esc(t('cancel')) + '</button>'
        : (x.state === 'done' ? '<span class="pill ok">' + esc(t(x.outgoing ? 'sent' : 'arrived')) + '</span>'
        : x.state === 'rejected' ? '<span class="pill wait">' + esc(t('rejected')) + '</span>'
        : x.state === 'cancelled' ? '<span class="pill">' + esc(t('cancelled')) + '</span>'
        : '<span class="pill bad">' + esc(t('failed')) + '</span>') +
          '<button type="button" class="xrow" data-act="transfer-remove" data-id="' + esc(x.id) + '" aria-label="' + esc(t('remove_row')) + '" title="' + esc(t('remove_row')) + '">×</button>';
      return '<div class="row"><span class="nm">' + esc(x.name) + '</span><span class="meta' + (x.state === 'failed' ? ' bad' : '') + '" id="tm-' + esc(x.id) + '">' + transferMeta(x) +
        '</span><span class="act">' + act + '</span>' +
        (x.state === 'active' || x.state === 'waiting' ? '<span class="prog"><i id="tp-' + esc(x.id) + '" style="width:' + pct.toFixed(1) + '%"></i></span>' : '') + '</div>';
    }).join('');
  }

  function renderInbox() {
    var s = S.settings;
    $('mode-ask').setAttribute('aria-pressed', s.accept_mode === 'ask');
    $('mode-auto').setAttribute('aria-pressed', s.accept_mode === 'auto');
    var hint = s.accept_mode !== 'auto' ? t('hint_ask') : s.auto_max ? t('hint_auto_max', size(s.auto_max)) : t('hint_auto');
    if (S.network && S.network.mode) hint += ' ' + t('hint_net', mode(S.network.mode));
    $('mode-hint').textContent = hint;
    $('inbox-dir').textContent = s.inbox_dir;

    // A phone that refused the app its Download folder at first start keeps files where no file manager shows them.
    var hidden = A && s.inbox_dir.indexOf('/storage/') !== 0;
    $('offers').innerHTML = (hidden ? '<div class="ask"><span>' + esc(t('store_hint')) + '</span><span class="acts"><button type="button" class="btn go" data-act="store-public">' + esc(t('store_btn')) + '</button></span></div>' : '') + S.offers.map(function (o) {
      var what = (o.count > 1 ? t('n_files', num(o.count)) + sep() : '') + size(o.total);
      return '<div class="ask"><span>' + t('offer_one', '<bdi>' + esc(o.peer) + '</bdi>', '<bdi>' + esc(o.name) + '</bdi>', esc(what)) + '</span>' +
        '<span class="acts"><button type="button" class="btn go" data-act="offer" data-ok="1" data-id="' + esc(o.id) + '">' + esc(t('accept')) + '</button>' +
        '<button type="button" class="btn" data-act="offer" data-id="' + esc(o.id) + '">' + esc(t('decline')) + '</button></span></div>';
    }).join('');

    function btn(cls, act, id, label, extra) { return '<button type="button" class="btn' + cls + '" data-act="' + act + '" data-id="' + id + '"' + (extra || '') + '>' + esc(t(label)) + '</button>'; }
    $('inbox').innerHTML = S.inbox.length ? S.inbox.map(function (i) {
      var id = esc(i.id), kept = i.state === 'kept';
      var meta = i.missing ? esc(t('missing')) : dots([size(i.size), i.files > 1 && esc(t('n_files', num(i.files))), esc(t('from', i.from)), esc(kept ? t('kept') : ago(i.at))]);
      var act = i.missing ? btn(' unlist', 'inbox-del', id, 'unlist')
        : kept ? btn('', 'inbox-open', id, 'show_folder', ' data-folder="1"') + btn(' unlist', 'inbox-del', id, 'unlist')
        : btn(' go', 'inbox-keep', id, 'keep') + btn('', 'inbox-open', id, 'open') + btn('', 'inbox-open', id, 'show_folder', ' data-folder="1"') + btn(' del', 'inbox-del', id, 'del', ' data-confirm="1"');
      var nm = i.missing ? '<span class="nm">' + esc(i.name) + '</span>' : '<button type="button" class="nm open" data-act="inbox-open" data-id="' + id + '">' + esc(i.name) + '</button>';
      return '<div class="row">' + nm + '<span class="meta">' + meta + '</span><span class="act">' + act + '</span></div>';
    }).join('') : '<p class="hint">' + esc(t('inbox_empty')) + '</p>';
  }

  function renderPair() {
    var dlg = $('dlg-pair'), p = S.pairs[0];
    if (!p) { if (dlg.open) dlg.close(); return; }
    var code = p.sas.slice(0, 3) + ' ' + p.sas.slice(3);
    $('pair-body').innerHTML = '<h2>' + esc(t('pair_with', p.name)) + '</h2>' +
      '<p class="hint">' + esc(t('pair_hint')) + '</p>' +
      '<div class="code">' + esc(code) + '</div>' +
      (p.waiting ? '<p class="center hint">' + esc(t('pair_wait')) + '</p>'
        : '<div class="line end"><button type="button" class="btn big" data-act="pair" data-id="' + esc(p.id) + '">' + esc(t('pair_no')) + '</button>' +
          '<button type="button" class="btn big go" data-act="pair" data-ok="1" data-id="' + esc(p.id) + '">' + esc(t('pair_yes')) + '</button></div>');
    if (!dlg.open) dlg.showModal();
  }

  function renderNew() {
    if (!$('dlg-new').open) return;
    $('new-status').textContent = t('new_status');
    renderNewBt();
    $('nearby').innerHTML = S.nearby.length ? S.nearby.map(function (n) {
      return '<div class="row"><span class="nm">' + esc(n.name) + ' · ' + kind(n.kind) + '</span><span class="meta">' + ltr(n.addr) + '</span>' +
        '<span class="act"><button type="button" class="btn go" data-act="pair-nearby" data-id="' + esc(n.id) + '">' + esc(t('pair_btn')) + '</button></span></div>';
    }).join('') : '<p class="hint">' + esc(t('nearby_empty')) + '</p>';
    $('static-hint').innerHTML = t('static_hint', ltr((S.me.ip || '?') + ':' + S.me.port), ltr(S.me.port));
    var g = S.guest;
    $('guest').innerHTML = !g
      ? '<div class="line"><button type="button" class="btn" data-act="guest-start">' + esc(t('guest_on')) + '</button><span class="hint">' + esc(t('guest_hint')) + '</span></div>'
      : '<div class="dlg" style="padding:0"><div class="qr">' + g.qr + '</div><p class="center">' + ltr(g.url) + '</p>' +
        '<p class="hint center">' + esc(t('guest_warn')) + '</p>' +
        (g.shared.length ? '<p class="hint">' + esc(t('guest_shared', g.shared.join(sep()))) + '</p>' : '') +
        '<div class="line end"><button type="button" class="btn" data-act="guest-share">' + esc(t('guest_share')) + '</button><button type="button" class="btn warn" data-act="guest-stop">' + esc(t('guest_off')) + '</button></div></div>';
  }

  // ------------------------------------------------------------------ Bluetooth
  // `newVia`: the kind of connection chosen in the dialog; `list`: what the system's Bluetooth knows;
  // `pick`: the paired device whose Bluetooth device is being chosen.
  var BT = { newVia: 'net', list: null, busy: '', err: '', pick: null, wait: null };
  function viaSeg(act, cur, id) {
    return '<div class="seg" role="group">' + ['net', 'bt'].map(function (v) {
      return '<button type="button" data-act="' + act + '" data-via="' + v + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + ' aria-pressed="' + (cur === v) + '"' + (BT.busy ? ' disabled' : '') + '>' + esc(t('via_' + v)) + '</button>';
    }).join('') + '</div>';
  }
  function btReady() { return S.bt.on && S.bt.wanted; }
  // The part both dialogs share: switching it on, then the list. `pick(d)` makes the button of a row.
  function btBox(act) {
    if (!S.bt.supported) return '<p class="hint">' + esc(t('bt_unsupported')) + '</p>';
    var err = BT.err ? '<p class="hint bad">' + esc(BT.err) + '</p>' : '';
    if (!btReady()) {
      return '<div class="line"><button type="button" class="btn go" data-act="bt-on"' + (BT.busy ? ' disabled' : '') + '>' + esc(t(BT.busy === 'on' ? 'bt_starting' : 'bt_turn_on')) + '</button></div>' + err;
    }
    var rows = (BT.list || []).map(function (d) {
      return '<div class="row"><span class="nm" dir="auto">' + esc(d.name || d.mac) + '</span><span class="meta">' + ltr(d.mac) + '</span><span class="act">' +
        '<button type="button" class="btn go" data-act="' + act + '" data-mac="' + esc(d.mac) + '"' + (BT.busy ? ' disabled' : '') + '>' + esc(t(BT.busy === d.mac ? 'bt_connecting' : 'connect')) + '</button></span></div>';
    }).join('');
    return '<div class="rows">' + (rows || (BT.list ? '<p class="hint">' + esc(t('bt_none')) + '</p>' : '')) + '</div>' + err +
      '<div class="line"><button type="button" class="btn" data-act="bt-list">' + esc(t('bt_list')) + '</button>' +
      (A && A.btSettings ? '<button type="button" class="btn" data-act="bt-settings">' + esc(t('bt_settings')) + '</button>' : '') +
      '<button type="button" class="btn" data-act="bt-off">' + esc(t('bt_turn_off')) + '</button></div>';
  }
  function renderNewBt() {
    var bt = BT.newVia === 'bt';
    $('new-via').innerHTML = viaSeg('new-via', BT.newVia);
    $('new-net').hidden = bt; $('new-bt').hidden = !bt;
    $('new-bt').innerHTML = bt ? '<ol class="steps">' + t('bt_steps').map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' + btBox('bt-pair') : '';
  }
  function btDraw() { renderNew(); if ($('dlg-peer').open) renderPeer(true); }
  function btList() {
    if (!btReady()) return Promise.resolve();
    return call('bt_devices').then(function (l) { BT.list = l; BT.err = ''; }, function (e) { BT.list = []; BT.err = e && e.message ? e.message : String(e); }).then(btDraw);
  }
  function btWork(what, job) {
    if (BT.busy) return Promise.resolve();
    BT.busy = what; BT.err = ''; btDraw();
    return job().catch(function (e) { BT.err = e && e.message ? e.message : String(e); })
      .then(reload).then(function () { BT.busy = ''; btDraw(); }, function (e) { BT.busy = ''; btDraw(); throw e; });
  }
  // On the phone the shell owns the radio: it is given the core's door and answers with its own.
  function btUp(ask) {
    if (!(A && A.btStart)) return call('bt_start');
    return call('bt_bridge').then(function (b) {
      return new Promise(function (resolve, reject) {
        var timer = setTimeout(function () { BT.wait = null; reject(new Error(t('bt_err_failed'))); }, 120000);
        BT.wait = function (err, port) {
          clearTimeout(timer); BT.wait = null;
          if (err) reject(new Error(t('bt_err_' + err))); else resolve(port);
        };
        A.btStart(b.port, b.token, b.service, ask);
      });
    }).then(function (port) { return call('bt_bridged', { port: port }); });
  }
  window.dbdBt = function (err, port) { if (BT.wait) BT.wait(err, port); };

  function renderPhone() {
    var dlg = $('dlg-phone');
    if (!dlg.open) return;
    var g = S.guest;
    $('phone-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t('phone_title')) + '</h2>' + xBtn() + '</div>' +
      '<p class="hint">' + esc(t('phone_intro')) + '</p>' +
      (!g ? '<p class="hint center">' + esc(t('phone_starting')) + '</p>'
        : '<ol class="steps">' + t('phone_steps').map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
          '<div class="qr">' + g.qr + '</div><p class="center">' + ltr(g.url) + '</p>' +
          '<p class="hint">' + esc(t('phone_note')) + ' ' + esc(t('guest_warn')) + '</p>' +
          '<div class="line end"><button type="button" class="btn" data-act="guest-reset" data-confirm="1">' + esc(t('phone_reset')) + '</button>' +
          '<button type="button" class="btn warn" data-act="guest-stop">' + esc(t('guest_off')) + '</button></div>');
  }

  var peerOpen = null;
  function modeSeg(act, id, cur) {
    return '<div class="seg" role="group">' + ['default', 'ask', 'auto'].map(function (m) {
      return '<button type="button" data-act="' + act + '" data-id="' + esc(id) + '" data-mode="' + m + '" aria-pressed="' + ((cur || 'default') === m) + '">' + esc(mode(m)) + '</button>';
    }).join('') + '</div>';
  }
  function renderPeer(force) {
    var dlg = $('dlg-peer');
    if (!dlg.open && !force) return;
    var p = S.peers.filter(function (x) { return x.id === peerOpen; })[0];
    if (!p) { if (dlg.open) dlg.close(); return; }
    // Do not redraw under the user's cursor while they type an address.
    if (!force && dlg.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;
    var netName = function (id) { var n = S.networks.filter(function (x) { return x.id === id; })[0]; return n ? n.name : t('net_deleted'); };
    $('peer-body').innerHTML = '<div class="dlg-head"><h2>' + esc(p.name) + '</h2>' + xBtn() + '</div>' +
      '<p class="hint">' + kind(p.kind) + ' · ' + (p.online ? (p.link === 'bt' ? esc(t('connected') + ' ' + t('bt_state')) : t('connected_from', ltr(p.addr))) : esc(t('unreachable'))) + ' · ' + esc(t('ident')) + ' ' + ltr(p.id.slice(0, 12)) + '</p>' +
      (S.bt.supported || p.via === 'bt' ? '<h3>' + esc(t('conn_type')) + '</h3>' + viaSeg('peer-via', BT.pick === p.id ? 'bt' : p.via, p.id) +
        (BT.pick === p.id ? '<p class="hint">' + esc(t('bt_choose')) + '</p>' + btBox('peer-bt')
          : p.via === 'bt' && !btReady() ? btBox('peer-bt') : BT.err ? '<p class="hint bad">' + esc(BT.err) + '</p>' : '') +
        (BT.busy === 'via' ? '<p class="hint">' + esc(t('bt_connecting')) + '</p>' : '') +
        (p.via === 'bt' || BT.pick === p.id ? '<p class="hint">' + esc(t('bt_peer_hint')) + '</p>' : '') : '') +
      '<h3>' + esc(t('accept_from_peer')) + '</h3>' + modeSeg('peer-mode', p.id, p.mode) +
      (S.me.clip && p.online ? '<h3>' + esc(t('clip')) + '</h3><div class="line">' + clipBtns(p.id) + '</div>' : '') +
      '<h3>' + esc(t('addresses')) + '</h3><div class="rows">' + (p.addrs.length ? p.addrs.map(function (a) {
        return '<div class="row"><span class="nm">' + ltr(a.host + ':' + a.port) + '</span><span class="meta">' + esc(a.net ? t('in_net', netName(a.net)) : t('static_any')) + '</span>' +
          '<span class="act"><button type="button" class="btn" data-act="addr-del" data-id="' + esc(p.id) + '" data-host="' + esc(a.host) + '" data-port="' + esc(a.port) + '">' + esc(t('del')) + '</button></span></div>';
      }).join('') : '<p class="hint">' + esc(t('no_addrs')) + '</p>') + '</div>' +
      '<div class="line"><input id="pa-host" class="ltr" placeholder="' + esc(t('addr_or_domain')) + '" aria-label="' + esc(t('address')) + '" autocomplete="off"><input id="pa-port" class="ltr port" inputmode="numeric" value="47800" aria-label="' + esc(t('port')) + '">' +
      '<button type="button" class="btn" data-act="addr-add" data-id="' + esc(p.id) + '">' + esc(t('add')) + '</button></div>' +
      '<label class="check"><input type="checkbox" id="pa-anywhere" checked> ' + esc(t('static_try')) + '</label>' +
      '<div class="line end"><button type="button" class="btn del" data-act="unpair" data-confirm="1" data-id="' + esc(p.id) + '">' + esc(t('unpair')) + '</button></div>';
    if (!dlg.open) dlg.showModal();
  }

  function openNet(id, saving) {
    var n = saving ? { id: '', name: (S.network && S.network.suggest) || '', mode: null } : S.networks.filter(function (x) { return x.id === id; })[0];
    if (!n) return;
    $('net-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t(saving ? 'net_save_title' : 'network')) + '</h2>' + xBtn() + '</div>' +
      '<label class="field">' + esc(t('name')) + '<input id="net-name" value="' + esc(n.name) + '" placeholder="' + esc(t('net_name_ph')) + '"></label>' +
      (saving ? '<p class="hint">' + esc(t('net_save_hint')) + '</p>'
        : '<h3>' + esc(t('accept_in_net')) + '</h3>' + modeSeg('net-mode', n.id, n.mode)) +
      '<div class="line end">' + (saving ? '' : '<button type="button" class="btn del" data-act="net-forget" data-confirm="1" data-id="' + esc(n.id) + '">' + esc(t('forget')) + '</button>') +
      '<button type="button" class="btn go" data-act="net-save" data-id="' + esc(n.id) + '">' + esc(t('save')) + '</button></div>';
    $('dlg-net').showModal();
    $('net-name').focus();
  }

  function openSettings() {
    var s = S.settings;
    function field(label, id, value, cls, extra) { return '<label class="field">' + esc(t(label)) + '<input id="' + id + '"' + (cls ? ' class="' + cls + '"' : '') + (extra || '') + ' value="' + esc(value) + '"></label>'; }
    function dir(label, id, value) {
      return '<div class="field"><label for="' + id + '">' + esc(t(label)) + '</label><div class="line"><input id="' + id + '" class="ltr" value="' + esc(value) + '">' +
        '<button type="button" class="btn" data-act="dir-pick" data-for="' + id + '">' + esc(t('choose')) + '</button></div></div>';
    }
    $('settings-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t('settings_title')) + '</h2>' + xBtn() + '</div>' +
      field('set_name', 'set-name', S.me.name) +
      dir('set_inbox', 'set-inbox', s.inbox_dir) +
      dir('set_keep', 'set-keep', s.keep_dir) +
      dir('set_board', 'set-board', s.board_dir) +
      field('set_max', 'set-max', +(s.auto_max / 1073741824).toFixed(2), 'ltr', ' inputmode="decimal"') +
      field('set_port', 'set-port', S.me.config_port, 'ltr', ' inputmode="numeric"') +
      '<label class="check"><input type="checkbox" id="set-always"' + (s.always_on ? ' checked' : '') + '> ' + esc(t('set_always')) + '</label>' +
      '<p class="hint">' + esc(t('set_always_hint')) + '</p>' +
      (S.me.remote ? '<label class="check"><input type="checkbox" id="set-remote"' + (s.remote_on ? ' checked' : '') + '> ' + esc(t('set_remote')) + '</label>' +
        '<p class="hint">' + esc(t('set_remote_hint')) + '</p>' : '') +
      '<p class="hint">' + esc(t('cur_addr')) + ' ' + ltr((S.me.ip || '?') + ':' + S.me.port) + ' · ' + esc(t('ident')) + ' ' + ltr(S.me.id.slice(0, 12)) + '</p>' +
      '<div class="line end"><button type="button" class="btn go" data-act="settings-save">' + esc(t('save')) + '</button></div>';
    $('dlg-settings').showModal();
  }

  // What another app shared with this one, waiting for the user to say where it goes.
  var shareWait = null;
  function renderShare(force) {
    var dlg = $('dlg-share');
    if (!shareWait || (!dlg.open && !force)) return;
    var n = shareWait.names, what = n.length > 1 ? t('n_files', num(n.length)) : n[0];
    var online = S.peers.some(function (p) { return p.online; });
    $('share-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t('share_title')) + '</h2>' + xBtn() + '</div>' +
      '<p class="hint"><bdi>' + esc(what) + '</bdi></p>' +
      (online ? '' : '<p class="hint">' + esc(t('share_none')) + '</p>') +
      '<div class="dirs">' + S.peers.map(function (p) {
        return '<button type="button" class="dir" data-act="share-to" data-id="' + esc(p.id) + '"' + (p.online ? '' : ' disabled') + '>' + icon(p.kind) +
          '<bdi>' + esc(p.name) + '</bdi>' + (p.online ? '' : '<span class="hint">' + esc(t(p.here ? 'unreachable' : 'not_here')) + '</span>') + '</button>';
      }).join('') + '<button type="button" class="dir" data-act="share-board">' + FOLDER + '<bdi>' + esc(t('board')) + '</bdi></button></div>';
    if (!dlg.open) dlg.showModal();
  }
  function shareDone() { var paths = shareWait ? shareWait.paths : []; shareWait = null; $('dlg-share').close(); return paths; }
  // Called at start, when the app comes back to the front, and by the shell when something is shared while the page is up.
  function takeShared() {
    if (!A || !A.takeShared || !S) return;
    var raw = A.takeShared();
    if (!raw) return;
    var got = JSON.parse(raw);
    if (!got.files.length) {
      // Shared text or a link can only go on the board; it is left in the box for the user to put.
      var el = $('board-text');
      el.value = got.text; el.scrollIntoView({ block: 'center' }); el.focus();
      return toast(t('share_text'));
    }
    var uris = got.files.map(function (f) { return f.uri; }), names = got.files.map(function (f) { return f.name; });
    // The files are opened at once: the other app lends them only for as long as this visit lasts.
    run(T.core.invoke('adopt', { uris: uris, names: names }).then(function (paths) {
      shareWait = { paths: paths, names: paths.map(function (p) { return p.replace(/^.*\//, ''); }) };
      renderShare(true);
    }));
  }
  window.dbdShared = takeShared;

  function render() {
    // A phone has no folder picker and nothing to "show in folder".
    document.body.classList.toggle('phone', S.me.kind === 'android');
    var want = S.settings.lang === 'en' ? 'en' : 'fa';
    if (want !== lang || !langApplied) { lang = want; langApplied = true; applyLang(); }
    renderBar(); renderNets(); renderDevs(); renderBoard(); renderTransfers(); renderInbox(); renderPair(); renderNew(); renderPhone(); renderPeer(false); renderShare(false); renderRemote();
  }
  function reload() { return call('snapshot').then(function (s) { S = s; render(); }); }


  // ------------------------------------------------------------------ remote control of another device
  // Presses go out one at a time and in order; pointer movement that piles up while one is on its way is merged.
  var R = { peer: null, tab: 'slides', queue: [], busy: false };
  try { R.tab = localStorage.getItem('dbd-remote-tab') || 'slides'; } catch (e) {}
  var RI = {
    prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 15l7-7 7 7"/></svg>',
    down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l7 7 7-7"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 5v14l9-7zM15 5h2v14h-2zM19 5h2v14h-2z"/></svg>',
    tnext: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M5 5v14l10-7zM17 5h2v14h-2z"/></svg>',
    tprev: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M19 5v14L9 12zM5 5h2v14H5z"/></svg>',
    volup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12"/></svg>',
    voldown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6"/></svg>',
    mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6"/></svg>'
  };

  function clipBtns(id) {
    return '<button type="button" class="btn" data-act="clip-push" data-id="' + esc(id) + '">' + esc(t('clip_push')) + '</button>' +
      '<button type="button" class="btn" data-act="clip-pull" data-id="' + esc(id) + '">' + esc(t('clip_pull')) + '</button>';
  }
  function rsend(act, x, y, at) {
    var last = R.queue[R.queue.length - 1];
    if ((act === 'move' || act === 'scroll' || act === 'laser') && last && last.act === act) { last.x += x || 0; last.y += y || 0; if (at) last.at = at; }
    else R.queue.push({ act: act, x: x || 0, y: y || 0, at: at });
    rpump();
  }
  function rpump() {
    if (R.busy || !R.queue.length || !R.peer) return;
    R.busy = true;
    var c = R.queue.shift();
    call('remote', { peer: R.peer, act: c.act, x: Math.round(c.x), y: Math.round(c.y), at: c.at })
      .then(function () { rstatus(''); }, function (e) { R.queue = []; rstatus(e && e.message ? e.message : String(e)); })
      .then(function () { R.busy = false; rpump(); });
  }
  function rstatus(msg) { var el = $('remote-err'); if (el) { el.textContent = msg; el.hidden = !msg; } }

  function openRemote(id) {
    R.peer = id; R.queue = [];
    drawRemote();
    $('dlg-remote').showModal();
    // While the remote is open the phone stays awake and its volume buttons belong to the remote.
    if (A && A.remoteMode) A.remoteMode(true);
  }
  $('dlg-remote').addEventListener('close', function () {
    if (R.laser) { R.laser = false; call('remote', { peer: R.peer, act: 'laser_off', x: 0, y: 0 }).catch(function () {}); }
    R.peer = null; R.queue = [];
    if (A && A.remoteMode) A.remoteMode(false);
  });
  R.speed = 1;
  try { var sp = localStorage.getItem('dbd-laser-speed'); if (/^[012]$/.test(sp)) R.speed = +sp; } catch (e) {}
  try { R.preview = localStorage.getItem('dbd-remote-preview') === '1'; } catch (e) {}

  // A picture of the other screen, renewed while it is shown, one at a time.
  function shotLoop() {
    if (R.shotBusy || !R.preview || !R.peer || R.tab !== 'slides' || !$('rshot')) return;
    R.shotBusy = true;
    var peer = R.peer;
    call('remote_shot', { peer: peer }).then(function (r) {
      var img = $('rshot');
      if (img && R.peer === peer) { img.src = 'data:image/jpeg;base64,' + r.jpeg; img.hidden = false; }
    }, function (e) {
      R.preview = false; rstatus(e && e.message ? e.message : String(e));
      var b = $('rprev'); if (b) b.textContent = t('r_preview');
    }).then(function () { R.shotBusy = false; setTimeout(shotLoop, 1200); });
  }

  function renderRemote() {
    if (!$('dlg-remote').open) return;
    var p = S.peers.filter(function (x) { return x.id === R.peer; })[0];
    if (!p) return $('dlg-remote').close();
    var st = $('remote-st');
    if (st) st.innerHTML = '<span class="dot' + (p.online ? ' on' : '') + '"></span>' + esc(p.online ? t('connected') : t('remote_away'));
  }

  function drawRemote() {
    var p = S.peers.filter(function (x) { return x.id === R.peer; })[0];
    if (!p) return;
    function k(act, icn, label, cls, rep) {
      return '<button type="button" class="rk' + (cls ? ' ' + cls : '') + '" data-rk="' + act + '"' + (rep ? ' data-rep="1"' : '') + '>' +
        (icn ? RI[icn] : '') + '<span dir="auto">' + esc(t(label)) + '</span></button>';
    }
    var tabs = ['slides', 'media', 'pointer', 'laser', 'system'];
    if (tabs.indexOf(R.tab) < 0) R.tab = 'slides';
    var body, big = R.preview ? 'huge low' : 'huge';
    if (R.tab === 'slides') {
      body = '<img class="rshot" id="rshot" alt="" hidden>' +
        '<div class="rgrid two">' + k('prev', 'prev', 'r_prev', big) + k('next', 'next', 'r_next', big + ' go') + '</div>' +
        '<div class="rgrid four">' + k('up', 'up', 'r_up', '', 1) + k('down', 'down', 'r_down', '', 1) + k('first', '', 'r_first') + k('last', '', 'r_last') + '</div>' +
        '<div class="rgrid three">' + k('start', '', 'r_start') + k('black', '', 'r_black') + k('stop', '', 'r_stop') + '</div>' +
        '<div class="line"><button type="button" class="btn" id="rprev" data-act="remote-preview">' + esc(t(R.preview ? 'r_preview_off' : 'r_preview')) + '</button></div>' +
        '<p class="hint">' + esc(t('r_hint_slides')) + '</p>';
    } else if (R.tab === 'media') {
      body = '<div class="rgrid three">' + k('track_prev', 'tprev', 'r_tprev', 'tall') + k('play', 'play', 'r_play', 'tall go') + k('track_next', 'tnext', 'r_tnext', 'tall') + '</div>' +
        '<div class="rgrid three">' + k('vol_down', 'voldown', 'r_voldown', 'tall', 1) + k('mute', 'mute', 'r_mute', 'tall') + k('vol_up', 'volup', 'r_volup', 'tall', 1) + '</div>' +
        '<div class="rgrid one">' + k('space', '', 'r_space') + '</div><p class="hint">' + esc(t('r_space_hint')) + '</p>';
    } else if (R.tab === 'pointer') {
      body = '<div class="pad" id="rpad"><span>' + esc(t('r_pad')) + '</span></div>' +
        '<div class="rgrid two even">' + k('click', '', 'r_click') + k('rclick', '', 'r_rclick') + '</div>';
    } else if (R.tab === 'laser') {
      var turns = window.DeviceMotionEvent && A;
      body = '<div class="pad laser" id="rlaser"><i id="rdot"></i></div>' +
        '<p class="hint">' + esc(t(turns ? 'r_laser' : 'r_laser_drag')) + '</p>' +
        (turns ? '<ul class="turns"><li>' + esc(t('r_turn_x')) + '</li><li>' + esc(t('r_turn_y')) + '</li><li>' + esc(t('r_turn_c')) + '</li></ul>' +
          '<h3>' + esc(t('r_speed')) + '</h3><div class="seg" role="group">' + [0, 1, 2].map(function (n) {
            return '<button type="button" data-act="laser-speed" data-n="' + n + '" aria-pressed="' + (R.speed === n) + '">' + esc(t('r_speed_' + n)) + '</button>';
          }).join('') + '</div>' : '');
    } else {
      body = '<div class="rgrid three">' + k('lock', '', 'r_lock', 'tall') + k('screen_off', '', 'r_screen_off', 'tall') + k('sleep', '', 'r_sleep', 'tall warn') + '</div>' +
        '<p class="hint">' + esc(t('r_sys_hint')) + '</p>' +
        (S.me.clip ? '<h3>' + esc(t('clip')) + '</h3><div class="line">' + clipBtns(p.id) + '</div><p class="hint">' + esc(t('clip_hint')) + '</p>' : '');
    }
    $('remote-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t('remote_title', p.name)) + '</h2>' + xBtn() + '</div>' +
      '<p class="hint rst" id="remote-st"></p>' +
      '<div class="seg" role="group">' + tabs.map(function (x) {
        return '<button type="button" data-act="remote-tab" data-tab="' + x + '" aria-pressed="' + (R.tab === x) + '">' + esc(t('rt_' + x)) + '</button>';
      }).join('') + '</div>' + body +
      '<p class="hint bad" id="remote-err" hidden></p>' +
      (A && A.remoteMode ? '<p class="hint">' + esc(t('r_hint_keys')) + '</p>' : '');
    renderRemote();
    if ($('rpad')) touchpad($('rpad'));
    if ($('rlaser')) { laserPad($('rlaser')); dotDraw(); }
    shotLoop();
  }

  // The laser: while a finger rests on the pad the dot shows; turning the phone or dragging moves it.
  // The pad is a small copy of the other screen, with the dot where it is over there.
  var DOT_W = 1920, DOT_H = 1080, dotAt = { x: 0.5, y: 0.5 };
  function dotDraw() {
    var m = $('rdot');
    if (m) { m.style.left = dotAt.x * 100 + '%'; m.style.top = dotAt.y * 100 + '%'; }
  }
  function laserMove(dx, dy) {
    dotAt.x = Math.max(0, Math.min(1, dotAt.x + dx / DOT_W));
    dotAt.y = Math.max(0, Math.min(1, dotAt.y + dy / DOT_H));
    dotDraw();
    rsend('laser', dx, dy, [Math.round(dotAt.x * 10000), Math.round(dotAt.y * 10000)]);
  }
  function laserStart() {
    R.laser = true; tilt.x = tilt.y = 0;
    dotAt.x = dotAt.y = 0.5; dotDraw();
    rsend('laser', 0, 0, [5000, 5000]);
  }
  function laserStop() { R.laser = false; rsend('laser_off'); dotAt.x = dotAt.y = 0.5; dotDraw(); }
  function laserPad(el) {
    var last = null;
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (last) return;
      el.setPointerCapture(e.pointerId);
      last = { x: e.clientX, y: e.clientY, id: e.pointerId };
      el.classList.add('on');
      laserStart();
    });
    el.addEventListener('pointermove', function (e) {
      if (!last || e.pointerId !== last.id) return;
      var dx = e.clientX - last.x, dy = e.clientY - last.y;
      // A resting finger is never quite still; small shifts are not a drag.
      if (!last.drag && dx * dx + dy * dy < 100) return;
      last.drag = true;
      last.x = e.clientX; last.y = e.clientY;
      laserMove(dx * 2.2, dy * 2.2);
    });
    function up(e) {
      if (!last || e.pointerId !== last.id) return;
      last = null; el.classList.remove('on');
      laserStop();
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  // Turning the phone moves the dot the way a laser in the hand would: turning to the left or right
  // moves it sideways, raising or lowering the top edge moves it up or down. The gyroscope reports
  // rates around the phone's own axes (alpha: across the screen, beta: along it, gamma: through it),
  // so gravity is used to find which way is up; it then works however the phone is held, and
  // rolling it in the hand does nothing.
  var tilt = { up: null, last: 0, x: 0, y: 0 };
  function laserSpeed() { return [26, 42, 66][R.speed]; }
  function dotDelta(rate, up, dt, gain) {
    // The axis that runs across the screen, as the user sees it, laid level with the ground.
    var ang = (screen.orientation && screen.orientation.angle || 0) * Math.PI / 180;
    var ax = [Math.cos(ang), -Math.sin(ang), 0];
    var d = ax[0] * up[0] + ax[1] * up[1];
    var h = [ax[0] - d * up[0], ax[1] - d * up[1], -d * up[2]], n = Math.sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]);
    // Held on its side there is no such axis to level; the plain one is close enough.
    if (n < 0.3) { h = ax; n = 1; }
    var yaw = rate[0] * up[0] + rate[1] * up[1] + rate[2] * up[2];
    var pitch = (rate[0] * h[0] + rate[1] * h[1] + rate[2] * h[2]) / n;
    // The trembling of a still hand is damped; a real turn is not.
    var v = Math.sqrt(yaw * yaw + pitch * pitch), soft = Math.min(1, v / 4);
    return { x: -yaw * dt * gain * soft, y: -pitch * dt * gain * soft };
  }
  window.addEventListener('devicemotion', function (e) {
    var r = e.rotationRate, g = e.accelerationIncludingGravity;
    if (!R.peer || R.tab !== 'laser' || !r || r.alpha == null || !g || g.x == null) return;
    var len = Math.sqrt(g.x * g.x + g.y * g.y + g.z * g.z);
    if (len > 4) {
      var now = [g.x / len, g.y / len, g.z / len];
      if (!tilt.up) tilt.up = now;
      var m = tilt.up.map(function (v, i) { return v * 0.9 + now[i] * 0.1; });
      var ml = Math.sqrt(m[0] * m[0] + m[1] * m[1] + m[2] * m[2]);
      if (ml > 0.1) tilt.up = [m[0] / ml, m[1] / ml, m[2] / ml];
    }
    var dt = Math.min(0.1, Math.max(0, (e.timeStamp - tilt.last) / 1000));
    tilt.last = e.timeStamp;
    if (!R.laser || !tilt.up) return;
    var d = dotDelta([r.alpha, r.beta, r.gamma], tilt.up, dt, laserSpeed());
    tilt.x += d.x; tilt.y += d.y;
    var x = Math.trunc(tilt.x), y = Math.trunc(tilt.y);
    if (x || y) { tilt.x -= x; tilt.y -= y; laserMove(x, y); }
  });

  // A key held down repeats, as on a keyboard: for scrolling and for the volume.
  (function () {
    var held = null, timer = null;
    function stop() { clearTimeout(timer); clearInterval(timer); timer = null; if (held) held.classList.remove('on'); held = null; }
    var body = $('remote-body');
    body.addEventListener('pointerdown', function (e) {
      var b = e.target.closest('[data-rk]');
      if (!b || e.button > 0) return;
      e.preventDefault();
      stop();
      // Sleep cuts the device off, so it takes a second press.
      if (b.dataset.rk === 'sleep' && !b.dataset.armed) {
        b.dataset.armed = '1';
        var label = b.querySelector('span'), old = label.textContent;
        label.textContent = t('sure');
        setTimeout(function () { if (b.isConnected) { delete b.dataset.armed; label.textContent = old; } }, 3000);
        return;
      }
      held = b; b.classList.add('on');
      rsend(b.dataset.rk);
      if (b.dataset.rep) timer = setTimeout(function () { timer = setInterval(function () { rsend(b.dataset.rk); }, 110); }, 380);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (n) { body.addEventListener(n, stop); });
    // Enter or Space on a focused key, for a keyboard user.
    body.addEventListener('click', function (e) { var b = e.target.closest('[data-rk]'); if (b && e.detail === 0) rsend(b.dataset.rk); });
  })();

  // Holding a finger on the remote must not select its text or open the copy menu.
  ['contextmenu', 'selectstart'].forEach(function (n) { $('dlg-remote').addEventListener(n, function (e) { e.preventDefault(); }); });

  function touchpad(el) {
    var pts = {}, start = null, moved = 0, two = false, scrollAcc = 0;
    function count() { return Object.keys(pts).length; }
    function avgY() { var s = 0, n = 0; for (var k in pts) { s += pts[k].y; n++; } return n ? s / n : 0; }
    el.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (count() === 1) { start = Date.now(); moved = 0; two = false; }
      else { two = true; scrollAcc = 0; }
      el.classList.add('on');
    });
    el.addEventListener('pointermove', function (e) {
      var p = pts[e.pointerId];
      if (!p) return;
      var dx = e.clientX - p.x, dy = e.clientY - p.y;
      if (count() >= 2) {
        var before = avgY();
        p.x = e.clientX; p.y = e.clientY;
        scrollAcc += avgY() - before;
        // Fingers going up push the page up, as on a phone.
        var steps = (scrollAcc / 22) | 0;
        if (steps) { scrollAcc -= steps * 22; rsend('scroll', 0, -steps); }
        return;
      }
      p.x = e.clientX; p.y = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      // Faster strokes travel further, so one swipe crosses a large screen.
      var speed = Math.sqrt(dx * dx + dy * dy), gain = 1.4 + Math.min(speed / 12, 2.2);
      rsend('move', dx * gain, dy * gain);
    });
    function up(e) {
      if (!pts[e.pointerId]) return;
      delete pts[e.pointerId];
      if (count()) return;
      el.classList.remove('on');
      if (e.type === 'pointerup' && !two && moved < 10 && Date.now() - start < 300) rsend('click');
    }
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  }
  // The phone's volume buttons, passed on by the Android shell while the remote is open.
  // A photo taken with the phone's camera for one device, handed back by the Android shell.
  window.dbdPhoto = function (peer, path) {
    if (!peer || !path) return;
    run(call('send', { peer: peer, paths: [path] }).then(function () { toast(t('photo_sent')); }));
  };
  window.dbdKey = function (key, repeat) {
    if (!R.peer) return;
    if (R.tab === 'media') return rsend(key === 'up' ? 'vol_up' : 'vol_down');
    if (R.tab === 'pointer') return rsend('scroll', 0, key === 'up' ? -3 : 3);
    if (R.tab !== 'slides') return;
    if (!repeat) rsend(key === 'up' ? 'prev' : 'next');
  };

  // ------------------------------------------------------------------ events from the core
  var pending = null;
  function refresh() {
    if (pending) return;
    pending = setTimeout(function () {
      pending = null;
      reload().catch(function () {});
    }, 40);
  }
  function onEvent(ev) {
    if (ev.type === 'changed') return refresh();
    if (ev.type === 'toast') return toast(ev.msg, ev.kind === 'warn' ? 'err' : '');
    if (ev.type === 'received') return toast(t('ev_received', ev.name, ev.from));
    if (ev.type === 'incoming') return toast(t('ev_incoming', ev.from));
    if (ev.type === 'board_got') return toast(t('board_got', ev.name));
    if (ev.type === 'progress' && S) {
      var x = S.transfers.filter(function (y) { return y.id === ev.id; })[0];
      if (!x) return;
      x.done = ev.done; x.speed = ev.speed;
      var bar = $('tp-' + ev.id), meta = $('tm-' + ev.id);
      if (bar) bar.style.width = (x.total ? Math.min(100, x.done / x.total * 100) : 0).toFixed(1) + '%';
      if (meta && x.state === 'active') meta.innerHTML = transferMeta(x);
    }
  }

  // ------------------------------------------------------------------ choosing files
  var pathsResolve = null;
  function pick(folder) {
    if (T) {
      return T.dialog.open({ multiple: !folder, directory: !!folder }).then(function (r) {
        var list = !r ? [] : Array.isArray(r) ? r : [r];
        // Android gives addresses only the app itself can open; the shell turns them into something the core can read.
        var foreign = list.some(function (p) { return /^content:/.test(p); });
        return foreign ? T.core.invoke('adopt', { uris: list }) : list;
      });
    }
    return new Promise(function (resolve) {
      pathsResolve = resolve;
      $('paths-title').textContent = t(folder ? 'paths_folder' : 'paths_files');
      $('paths-text').value = '';
      $('dlg-paths').showModal();
      $('paths-text').focus();
    });
  }
  $('dlg-paths').addEventListener('close', function () { if (pathsResolve) { pathsResolve([]); pathsResolve = null; } });
  // ------------------------------------------------------------------ choosing a folder
  // The desktop app asks the system. A phone and the browser have no folder picker, so the UI browses folders itself.
  var dirResolve = null, dirState = null;
  function pickDir(current) {
    if (T && !A) return T.dialog.open({ directory: true, defaultPath: current || undefined }).then(function (r) { return r || null; });
    return loadDir(current).then(function () {
      return new Promise(function (resolve) { dirResolve = resolve; $('dlg-dir').showModal(); });
    });
  }
  function loadDir(path) { return call('list_dir', { path: path || '' }).then(function (d) { dirState = d; renderDir(); }); }
  function joinPath(dir, name) {
    var sep = dir.indexOf('\\') >= 0 && dir.indexOf('/') < 0 ? '\\' : '/';
    return dir.replace(/[\/\\]$/, '') + sep + name;
  }
  var FOLDER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M3 7a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/></svg>';
  function renderDir() {
    var d = dirState;
    function row(label, path, up) { return '<button type="button" class="dir' + (up ? ' up' : '') + '" data-act="dir-go" data-path="' + esc(path) + '">' + FOLDER + '<bdi>' + esc(label) + '</bdi></button>'; }
    $('dir-body').innerHTML = '<div class="dlg-head"><h2>' + esc(t('dir_title')) + '</h2>' + xBtn() + '</div>' +
      '<p class="hint">' + ltr(d.path) + '</p>' +
      (A && !A.allFiles() ? '<div class="ask"><span>' + esc(t('all_files_hint')) + '</span><span class="acts"><button type="button" class="btn go" data-act="all-files">' + esc(t('all_files_btn')) + '</button></span></div>' : '') +
      '<div class="dirs">' + (d.parent ? row(t('dir_up'), d.parent, true) : '') +
      (d.dirs.length ? d.dirs.map(function (n) { return row(n, joinPath(d.path, n)); }).join('') : '<p class="hint">' + esc(t('dir_empty')) + '</p>') + '</div>' +
      '<div class="line"><input id="dir-new" placeholder="' + esc(t('dir_new_ph')) + '" aria-label="' + esc(t('dir_new_ph')) + '" autocomplete="off">' +
      '<button type="button" class="btn" data-act="dir-new">' + esc(t('dir_new')) + '</button></div>' +
      '<div class="line end"><button type="button" class="btn go big" data-act="dir-ok">' + esc(t('dir_ok')) + '</button></div>';
  }
  $('dlg-dir').addEventListener('close', function () { if (dirResolve) { dirResolve(null); dirResolve = null; } });
  // Coming back from the system's permission screen, the folder list may have grown.
  document.addEventListener('visibilitychange', function () { if (!document.hidden && $('dlg-dir').open && dirState) run(loadDir(dirState.path)); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) takeShared(); });
  $('dlg-share').addEventListener('close', function () { shareWait = null; });

  // Asks the phone for storage access and resolves once it is given; the answer comes from a system screen, so it is polled for.
  function storageAccess() {
    if (A.allFiles()) return Promise.resolve(true);
    A.askAllFiles();
    return new Promise(function (resolve) {
      var tries = 0, timer = setInterval(function () {
        if (A.allFiles() || ++tries > 120) { clearInterval(timer); resolve(A.allFiles()); }
      }, 500);
    });
  }
  function usePublicDirs() {
    var base = '/storage/emulated/0/Download/DastBeDast/';
    return call('set_dirs', { inbox_dir: base + 'Inbox', keep_dir: base + 'Files', board_dir: base + 'Board' }).then(function () { toast(t('store_done')); });
  }

  // Opens a received file, or the folder it is in.
  function openItem(cmd, d, path) {
    if (!A) return call(cmd, { id: d.id, folder: !!d.folder });
    var target = d.folder ? String(path || '').replace(/\/[^\/]*$/, '') : path;
    if (!target || !A.open(target, !!d.folder)) toast(t('cant_open', target || ''), 'err');
  }

  function send(peer, folder) {
    return pick(folder).then(function (paths) { if (paths.length) return call('send', { peer: peer, paths: paths }); });
  }
  function boardPut(folder) {
    return pick(folder).then(function (paths) { if (paths.length) return call('board_put', { paths: paths }); });
  }
  function boardItem(id) { return S.board.filter(function (b) { return b.id === id; })[0] || {}; }

  // ------------------------------------------------------------------ actions
  var ACTS = {
    'lang': function () { return call('set_lang', { lang: lang === 'en' ? 'fa' : 'en' }).then(reload); },
    'newconn': function () { BT.err = ''; $('dlg-new').showModal(); renderNew(); return call('pairing_open', { secs: 300 }); },
    'settings': openSettings,
    'save-net': function () { openNet('', true); },
    'net': function (d) { openNet(d.id, false); },
    'net-save': function (d) {
      var name = $('net-name').value;
      return call(d.id ? 'rename_network' : 'save_network', { id: d.id, name: name }).then(function () { $('dlg-net').close(); });
    },
    'net-mode': function (d) { return call('set_network_mode', { id: d.id, mode: d.mode }).then(function () { $('dlg-net').close(); }); },
    'net-forget': function (d) { return call('forget_network', { id: d.id }).then(function () { $('dlg-net').close(); }); },
    'accept': function (d) { return call('set_accept', { mode: d.mode }); },
    'send-files': function (d) { return send(d.id, false); },
    'send-folder': function (d) { return send(d.id, true); },
    'cancel': function (d) { return call('cancel', { id: d.id }); },
    'clear-transfers': function () { return call('clear_transfers'); },
    'transfer-remove': function (d) { return call('remove_transfer', { id: d.id }); },
    'offer': function (d) { return call('offer_decide', { id: d.id, ok: !!d.ok }); },
    'inbox-keep': function (d) { return call('inbox_keep', { id: d.id }); },
    'inbox-open': function (d) { return openItem('inbox_open', d, (S.inbox.filter(function (i) { return i.id === d.id; })[0] || {}).path); },
    'inbox-del': function (d) { return call('inbox_delete', { id: d.id }); },
    'board-text': function () {
      var el = $('board-text'), text = el.value.trim();
      if (!text) { el.focus(); return; }
      return call('board_text', { text: text }).then(function () { el.value = ''; });
    },
    'board-files': function () { return boardPut(false); },
    'board-folder': function () { return boardPut(true); },
    'share-to': function (d) { return call('send', { peer: d.id, paths: shareDone() }); },
    'share-board': function () { return call('board_put', { paths: shareDone() }); },
    'board-get': function (d) { return call('board_get', { id: d.id }); },
    'board-keep': function (d) { return call('board_keep', { id: d.id }); },
    'board-open': function (d) { return openItem('board_open', d, boardItem(d.id).path); },
    'board-remove': function (d) { return call('board_remove', { id: d.id }); },
    'board-copy': function (d) { return copyText(boardItem(d.id).text || '').then(function () { toast(t('copied')); }); },
    'board-link': function (d) {
      var url = boardItem(d.id).text || '';
      if (A) { if (!A.openUrl(url)) toast(t('cant_open', url), 'err'); return; }
      return call('open_url', { url: url });
    },
    'dir-pick': function (d) { return pickDir($(d.for).value.trim()).then(function (p) { if (p) $(d.for).value = p; }); },
    'dir-go': function (d) { return loadDir(d.path); },
    'dir-new': function () {
      var name = $('dir-new').value.trim();
      if (!name) { $('dir-new').focus(); return; }
      return call('make_dir', { path: dirState.path, name: name }).then(function (r) { return loadDir(r.path); });
    },
    'dir-ok': function () {
      var done = dirResolve, path = dirState.path; dirResolve = null;
      $('dlg-dir').close();
      if (done) done(path);
    },
    'all-files': function () { return storageAccess().then(function () { if ($('dlg-dir').open && dirState) return loadDir(dirState.path); }); },
    // Newer phones let an app write to Download as it is; older ones need the permission first.
    'store-public': function () {
      return usePublicDirs().catch(function () {
        return storageAccess().then(function (ok) { if (!ok) throw new Error(t('store_denied')); return usePublicDirs(); });
      });
    },
    'pair': function (d) { return call('pair_decide', { id: d.id, ok: !!d.ok }); },
    'pair-nearby': function (d) { return call('pair_nearby', { id: d.id }); },
    'pair-addr': function () {
      var host = $('addr-host').value.trim();
      if (!host) { toast(t('enter_addr'), 'err'); return; }
      return call('pair_addr', { host: host, port: +$('addr-port').value, anywhere: $('addr-anywhere').checked });
    },
    'scan': function () {
      var b = $('btn-scan'); b.disabled = true; b.textContent = t('scanning');
      return call('scan').then(function (r) { toast(r.found ? t('scan_found', num(r.found)) : t('scan_none')); })
        .finally(function () { b.disabled = false; b.textContent = t('scan'); });
    },
    'phone': function () { $('dlg-phone').showModal(); renderPhone(); return call('guest_start'); },
    'guest-reset': function () { return call('guest_reset'); },
    'guest-clear': function () { return call('guest_clear'); },
    'guest-start': function () { return call('guest_start'); },
    'guest-stop': function () { if ($('dlg-phone').open) $('dlg-phone').close(); return call('guest_stop'); },
    'guest-share': function () { return pick(false).then(function (p) { if (p.length) return call('guest_share', { paths: p }); }); },
    'new-via': function (d) { BT.newVia = d.via; BT.err = ''; renderNew(); if (d.via === 'bt') return btList(); },
    'bt-on': function () { return btWork('on', function () { return btUp(true); }).then(btList); },
    'bt-off': function () { if (A && A.btStop) A.btStop(); return call('bt_stop').then(reload).then(btDraw); },
    'bt-list': function () { return btList(); },
    'bt-settings': function () { A.btSettings(); },
    'bt-pair': function (d) { return btWork(d.mac, function () { return call('pair_bt', { mac: d.mac }); }); },
    'peer-via': function (d) {
      var p = S.peers.filter(function (x) { return x.id === d.id; })[0];
      BT.err = ''; BT.pick = null;
      // Without Bluetooth on here, or without knowing which device this is, that comes first.
      if (d.via === 'bt' && (!btReady() || !p.bt)) { BT.pick = d.id; renderPeer(true); return btList(); }
      return btWork('via', function () { return call('set_peer_via', { id: d.id, via: d.via }); });
    },
    'peer-bt': function (d) {
      return btWork(d.mac, function () { return call('set_peer_via', { id: peerOpen, via: 'bt', mac: d.mac }).then(function () { BT.pick = null; }); });
    },
    'peer': function (d) { BT.pick = null; BT.err = ''; peerOpen = d.id; renderPeer(true); },
    'remote': function (d) { openRemote(d.id); },
    'remote-preview': function () {
      R.preview = !R.preview;
      try { localStorage.setItem('dbd-remote-preview', R.preview ? '1' : '0'); } catch (e) {}
      drawRemote();
    },
    'clip-push': function (d) { return call('clip_push', { peer: d.id }).then(function () { toast(t('clip_pushed')); }); },
    'clip-pull': function (d) { return call('clip_pull', { peer: d.id }).then(function () { toast(t('clip_pulled')); }); },
    'photo': function (d) { A.takePhoto(d.id); },
    'laser-speed': function (d) { R.speed = +d.n; try { localStorage.setItem('dbd-laser-speed', d.n); } catch (e) {} drawRemote(); },
    'remote-tab': function (d) { R.tab = d.tab; try { localStorage.setItem('dbd-remote-tab', d.tab); } catch (e) {} drawRemote(); },
    'peer-mode': function (d) { return call('set_peer_mode', { id: d.id, mode: d.mode }).then(reload).then(function () { renderPeer(true); }); },
    'addr-add': function (d) {
      var host = $('pa-host').value.trim();
      if (!host) { toast(t('enter_addr'), 'err'); return; }
      return call('add_peer_addr', { id: d.id, host: host, port: +$('pa-port').value, anywhere: $('pa-anywhere').checked })
        .then(reload).then(function () { renderPeer(true); });
    },
    'addr-del': function (d) {
      return call('remove_peer_addr', { id: d.id, host: d.host, port: +d.port }).then(reload).then(function () { renderPeer(true); });
    },
    'unpair': function (d) { $('dlg-peer').close(); return call('unpair', { id: d.id }); },
    'paths-ok': function () {
      var list = $('paths-text').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
      var done = pathsResolve; pathsResolve = null;
      $('dlg-paths').close();
      if (done) done(list);
    },
    'settings-save': function () {
      var max = Math.max(0, parseFloat($('set-max').value) || 0);
      var jobs = [
        call('set_name', { name: $('set-name').value }),
        call('set_dirs', { inbox_dir: $('set-inbox').value.trim(), keep_dir: $('set-keep').value.trim(), board_dir: $('set-board').value.trim() }),
        call('set_accept', { mode: S.settings.accept_mode, auto_max: Math.round(max * 1073741824) }),
        call('set_always_on', { on: $('set-always').checked })
      ];
      if ($('set-remote')) jobs.push(call('set_remote_on', { on: $('set-remote').checked }));
      if (+$('set-port').value !== S.me.config_port) jobs.push(call('set_port', { port: +$('set-port').value }));
      return Promise.all(jobs).then(function () { $('dlg-settings').close(); toast(t('saved')); });
    }
  };

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el || el.disabled) return;
    var fn = ACTS[el.dataset.act];
    if (!fn) return;
    // Destructive actions need a second click.
    if (el.dataset.confirm && !el.dataset.armed) {
      el.dataset.armed = '1';
      var old = el.textContent;
      el.textContent = t('sure');
      setTimeout(function () { if (el.isConnected) { delete el.dataset.armed; el.textContent = old; } }, 3000);
      return;
    }
    run(fn(el.dataset));
  });
  $('board-text').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); run(ACTS['board-text']()); } });

  $('dlg-new').addEventListener('close', function () { run(call('pairing_close')); });
  // The pairing code must be answered, not dismissed with Escape.
  $('dlg-pair').addEventListener('cancel', function (e) { e.preventDefault(); });
  // Keep this device open for pairing for as long as the dialog stays open.
  setInterval(function () { if ($('dlg-new').open) call('pairing_open', { secs: 300 }).catch(function () {}); }, 120000);
  // Relative times ("5 minutes ago") drift; redraw the lists now and then.
  setInterval(function () { if (S) { renderBoard(); renderTransfers(); renderInbox(); } }, 30000);

  // Files dropped from the file manager onto a device card or onto the shared board (desktop app only).
  if (T) {
    T.event.listen('tauri://drag-drop', function (e) {
      var p = e.payload, pos = p.position || { x: 0, y: 0 }, r = window.devicePixelRatio || 1;
      var el = document.elementFromPoint(pos.x / r, pos.y / r);
      var card = el && el.closest('[data-peer]');
      if (card) return run(call('send', { peer: card.dataset.peer, paths: p.paths }));
      if (el && el.closest('[data-guest]')) return run(call('guest_share', { paths: p.paths }));
      if (el && el.closest('#board-box')) return run(call('board_put', { paths: p.paths }));
      toast(t('drop_hint'), 'err');
    });
  }

  listen(onEvent);
  reload().then(function () {
    run(Promise.resolve().then(takeShared));
    // Bluetooth was left on: it comes back without a question, if the phone allows it right now.
    if (A && A.btStart && S.bt.wanted && !S.bt.on) btUp(false).catch(function () {});
  }, function (e) {
    document.querySelector('main').innerHTML = '<p class="empty" style="margin:24px">' + esc(t('no_core', e.message)) + '</p>';
  });
})();
