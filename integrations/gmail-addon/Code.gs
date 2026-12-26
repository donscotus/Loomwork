// Gmail add-on: turn the open email into a task.
// Set APP_URL here and in appsscript.json (urlFetchWhitelist). Use the same address, with no slash here.
var APP_URL = 'https://YOUR-APP-ADDRESS';

function props() { return PropertiesService.getUserProperties(); }

function call(method, path, body) {
  var res = UrlFetchApp.fetch(APP_URL + path, {
    method: method, contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + props().getProperty('token') },
    payload: body ? JSON.stringify(body) : undefined
  });
  var data = {};
  try { data = JSON.parse(res.getContentText()); } catch (e) {}
  if (res.getResponseCode() >= 300) throw new Error(data.error || 'The app returned ' + res.getResponseCode());
  return data;
}

function onHomepage() {
  return props().getProperty('token') ? message('Open an email to turn it into a task.', true) : connectCard();
}

function connectCard(note) {
  var s = CardService.newCardSection();
  if (note) s.addWidget(CardService.newTextParagraph().setText(escapeHtml(note)));
  s.addWidget(CardService.newTextParagraph().setText('In the app, open Settings and create an API token. Paste it here.'));
  s.addWidget(CardService.newTextInput().setFieldName('token').setTitle('API token'));
  s.addWidget(CardService.newTextButton().setText('Connect').setOnClickAction(CardService.newAction().setFunctionName('connect')));
  return CardService.newCardBuilder().setHeader(CardService.newCardHeader().setTitle('Connect your account')).addSection(s).build();
}

function connect(e) {
  props().setProperty('token', String((e.formInput && e.formInput.token) || '').trim());
  try { call('get', '/api/v1/projects'); } catch (err) {
    props().deleteProperty('token');
    return update(connectCard(err.message));
  }
  return update(message('Connected. Open an email to turn it into a task.', true));
}

function disconnect() { props().deleteProperty('token'); return update(connectCard()); }

function onMessage(e) {
  if (!props().getProperty('token')) return connectCard();
  GmailApp.setCurrentMessageAccessToken(e.gmail.accessToken);
  var msg = GmailApp.getMessageById(e.gmail.messageId), projects;
  try { projects = call('get', '/api/v1/projects').projects; } catch (err) { return connectCard(err.message); }

  var pick = CardService.newSelectionInput().setType(CardService.SelectionInputType.DROPDOWN).setFieldName('project').setTitle('Project').addItem('No project', '', true);
  projects.slice(0, 99).forEach(function (p) { pick.addItem(p.name, p.id, false); });
  var s = CardService.newCardSection()
    .addWidget(CardService.newTextInput().setFieldName('title').setTitle('Task').setValue((msg.getSubject() || 'Email with no subject').slice(0, 300)))
    .addWidget(pick)
    .addWidget(CardService.newDatePicker().setFieldName('due').setTitle('Due date'))
    .addWidget(CardService.newTextInput().setFieldName('notes').setTitle('Notes').setMultiline(true))
    .addWidget(CardService.newTextButton().setText('Create task').setOnClickAction(CardService.newAction().setFunctionName('createTask').setParameters({
      from: msg.getFrom(), thread: e.gmail.threadId
    })));
  return CardService.newCardBuilder().setHeader(CardService.newCardHeader().setTitle('New task from this email')).addSection(s).build();
}

function createTask(e) {
  var f = e.formInput || {}, due = f.due && (f.due.msSinceEpoch || f.due);
  try {
    var t = call('post', '/api/v1/tasks', {
      title: f.title || 'Email task', project: f.project || null, assign_me: true,
      due_on: due ? Utilities.formatDate(new Date(Number(due)), 'UTC', 'yyyy-MM-dd') : null,
      notes: (f.notes ? f.notes + '\n\n' : '') + 'From: ' + e.parameters.from,
      link: { name: 'Email thread', url: 'https://mail.google.com/mail/#all/' + e.parameters.thread }
    });
    var s = CardService.newCardSection().addWidget(CardService.newTextParagraph().setText('Task created and assigned to you.'))
      .addWidget(CardService.newTextButton().setText('Open task').setOpenLink(CardService.newOpenLink().setUrl(t.url)));
    return update(CardService.newCardBuilder().addSection(s).build());
  } catch (err) {
    return CardService.newActionResponseBuilder().setNotification(CardService.newNotification().setText(err.message)).build();
  }
}

function message(text, canDisconnect) {
  var s = CardService.newCardSection().addWidget(CardService.newTextParagraph().setText(text));
  if (canDisconnect) s.addWidget(CardService.newTextButton().setText('Disconnect').setOnClickAction(CardService.newAction().setFunctionName('disconnect')));
  return CardService.newCardBuilder().addSection(s).build();
}
function update(card) { return CardService.newActionResponseBuilder().setNavigation(CardService.newNavigation().updateCard(card)).build(); }
function escapeHtml(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
