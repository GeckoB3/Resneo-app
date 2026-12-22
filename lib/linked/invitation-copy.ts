/**
 * What ResNeo says when a business invites another that may not be on ResNeo yet, at the front door
 * to working together, and when an invitation to a collective goes with an accepted link (web
 * `src/lib/linked-accounts/collective-copy-invitations.ts`; UX audit CO-2, CO-3, CO-6, CO-14).
 *
 * Part of the setup deck (`setup-copy.ts`), which spreads these in: read them with `setupCopy`,
 * never from here. Same keys and sentences as the web, so somebody reading a phone and somebody
 * reading a laptop hear the same words. The `app.*` keys are the phone's own: it has one share
 * sheet where the web has a button for each app.
 */
export const INVITATION_COPY = {
  // The phone's own
  'app.invite.share.body':
    'Send it any way you like: WhatsApp, a text or an email. The message is written for you, and nothing goes until you send it there.',
  'app.invite.share.send': 'Send the invitation',
  'app.invite.share.failed': 'We could not open your phone\u2019s share options. Copy the link instead.',
  'app.invite.share.copyFailed': 'Your phone would not copy it. Press and hold the link to copy it.',
  'app.together.collectives': 'See your collectives and invitations',
  'app.together.already': 'You are part of {collective}. Everything about it is in Manage Collective.',
  'app.together.find': 'Find a business',
  'app.together.checking': 'Checking the business...',
  'app.together.checkFailed': 'We could not check that business. Please try again.',

  // The same as the web
  'businessInvite.heading': 'Not on ResNeo yet? Send them an invitation',
  'businessInvite.body.collective':
    'They get a link that starts their free trial. When their set-up is finished, it asks them to join {collective}.',
  'businessInvite.body.link':
    'They get a link that starts their free trial. When their set-up is finished, it asks them to link with you.',
  'businessInvite.name.label': 'Who are you inviting?',
  'businessInvite.name.help':
    'A first name is enough. It is used in the message you send, and in your list of invitations.',
  'businessInvite.name.missing': 'Type a name first.',
  'businessInvite.create': 'Create invitation',
  'businessInvite.failed': 'We could not create the invitation. Please try again.',
  'businessInvite.share.title': 'Send the invitation to {name}',
  'businessInvite.share.once':
    'It works for one business and lasts 30 days. Send it only to the person it is meant for.',
  'businessInvite.share.copy': 'Copy link',
  'businessInvite.share.copied': 'Copied',
  'businessInvite.share.address': 'The invitation link',
  'businessInvite.share.qr': 'If they are with you, they can scan this with their phone\u2019s camera.',
  'businessInvite.share.qrAlt': 'QR code that opens the invitation for {name}',
  'businessInvite.share.done': 'Done',
  'businessInvite.list.heading': 'Invited, not signed up yet',
  'businessInvite.list.sent': 'Sent {date}. Works until {expires}.',
  'businessInvite.list.expired': 'This invitation ran out on {expires}. Resend it to give them another 30 days.',
  'businessInvite.list.resend': 'Resend',
  'businessInvite.list.resendAria': 'Resend the invitation to {name}',
  'businessInvite.list.cancel': 'Cancel invitation',
  'businessInvite.list.cancelAria': 'Cancel the invitation to {name}',
  'businessInvite.list.cancelTitle': 'Cancel the invitation to {name}?',
  'businessInvite.list.cancelBody': 'The link you sent them stops working. You can invite them again at any time.',
  'businessInvite.list.keep': 'Keep it',
  'businessInvite.list.failed': 'We could not load your invitations.',
  'businessInvite.list.retry': 'Try again',
  'businessInvite.list.resendFailed': 'We could not resend the invitation. Please try again.',
  'businessInvite.list.cancelFailed': 'We could not cancel the invitation. Please try again.',
  'businessInvite.list.cancelled': 'Invitation to {name} cancelled.',
  'businessInvite.join.invitation': 'Your invitation',
  'businessInvite.join.noFailed': 'We could not do that. Please try again.',
  'businessInvite.join.title': 'Join {collective}',
  'businessInvite.join.linkTitle': 'Link with {host}',
  'businessInvite.join.body': '{host} has invited you to join {collective} with {venue}.',
  'businessInvite.join.linkBody': '{host} has invited you to link your businesses, with {venue}.',
  'businessInvite.join.next': 'The next step shows what joining means. Nothing changes until you agree there.',
  'businessInvite.join.linkNext': 'The next step shows what you would share. Nothing changes until you both agree.',
  'businessInvite.join.once': 'The invitation works for one business, so check that {venue} is the right one.',
  'businessInvite.join.continue': 'Continue',
  'businessInvite.join.later': 'Not now',
  'businessInvite.join.no': 'No, thank you',
  'businessInvite.join.close': 'Close',
  'businessInvite.join.loading': 'Opening the invitation...',
  'businessInvite.join.failed': 'We could not open the invitation. Please try again.',
  'businessInvite.join.retry': 'Try again',
  'banner.savedInvitation.collective': '{host} has invited you to join {collective}.',
  'banner.savedInvitation.link': '{host} has invited you to link your businesses.',
  'banner.savedInvitation.cta': 'Open invitation',
  'setup.level.askToJoin': 'Ask to join {collective}',
  'setup.collective.ask.body':
    '{venue} hosts {collective}. Send your link request with this note and they can invite you as they accept it. Nothing is joined until you agree to their invitation.',
  'setup.collective.ask.option': 'Ask to join {collective}',
  'setup.collective.ask.note': 'I would like to join {collective}. Could you invite me when you accept this link?',
  'respond.invite.label': 'Also invite {venue} to {collective}',
  'respond.invite.help':
    'They are asked to join as soon as you accept the link. They join only if they agree, and you can cancel the invitation until then.',
  'respond.invite.blocked': '{venue} cannot be invited to {collective} yet: {reason}',
  'respond.invite.sent': 'You are linked with {venue}, and we have asked them to join {collective}.',
  'respond.invite.failed': 'You are linked with {venue}, but the invitation to {collective} did not go: {error}',
  'respond.invite.retry': 'Send the invitation again',
  'respond.invite.offer.heading': 'Would you like {venue} on {collective} too?',
  'respond.invite.offer.body':
    'A collective needs full access both ways, and this link has less. Change the link first, then invite {venue} from Manage Collective, under Businesses.',
  'respond.invite.offer.bodyFull': 'They join only if they agree.',
  'respond.invite.offer.change': 'Change the link',
  'respond.invite.offer.cta': 'Invite {venue} to {collective}',
  'together.notPossible': 'Your business cannot link with others on its current plan.',
  'together.title': 'Work with other businesses under one roof',
  'together.navLabel': 'Work together',
  'together.subtitle':
    'Rent a chair or a room, or share a building? Take bookings together, or just see who is in when.',
  'together.page.title': 'Share one booking page',
  'together.page.body':
    'Clients book any of you in one place. Each business keeps its own calendar, clients and payments. This is called a collective.',
  'together.page.cta': 'Start a shared booking page',
  'together.diaries.title': 'Just see each other\u2019s diaries',
  'together.diaries.body':
    'You stay separate, and see when the others are busy. You choose how much each of you can see.',
  'together.diaries.cta': 'Link with a business',
  'together.start.nameStep': 'What is it called?',
  'together.start.peopleStep': 'Who works with you?',
  'together.start.peopleHelp':
    'Add everyone you want on the shared booking page. Each of them has their own ResNeo account and is asked before they join.',
  'together.start.address': 'Address of the shared booking page',
  'together.start.addressFailed': 'We could not check this address. Please try again.',
  'together.start.addExisting': 'Already on ResNeo',
  'together.start.addNew': 'Not on ResNeo yet',
  'together.start.addNewPlaceholder': 'Their first name',
  'together.start.narrowLink':
    'you are linked with less than full access. Open your link with {venue} and change it first',
  'together.start.needName': 'Give it a name first.',
  'together.start.needAddress': 'Choose a free address first.',
  'together.start.needAck': 'Tick the box to say you understand what each business can see and do.',
  'together.start.add': 'Add',
  'together.start.remove': 'Remove',
  'together.start.removeAria': 'Remove {name}',
  'together.start.listLabel': 'People to invite',
  'together.start.listEmpty': 'Nobody yet. Add at least one person.',
  'together.start.onResneo': 'On ResNeo. We send them the invitation.',
  'together.start.notOnResneo': 'Not on ResNeo yet. You send them the link next.',
  'together.start.accessStep': 'What everyone can see and do',
  'together.start.access.1':
    'To run one shared booking page, each business can see the others\u2019 bookings and client details, and can make, move and cancel bookings for them.',
  'together.start.access.2': 'We set this up for you. It starts with each business when they agree to join.',
  'together.start.access.3':
    'Money goes to the business the client books with. Nobody can see another\u2019s bank or payment details.',
  'together.start.access.4':
    'Any business can leave at any time. A link between two businesses stays until one of them ends it.',
  'together.start.ack': 'I understand what each business can see and do.',
  'together.start.back': 'Back',
  'together.start.send': 'Create and invite',
  'together.start.failed': 'We could not start your shared booking page. Please try again.',
  'together.start.noneInvited': 'Nobody could be invited, so nothing was created. {reason}',
  'together.done.title': '{collective} is ready for people to join',
  'together.done.sent': 'We have asked {venueList} to join.',
  'together.done.toSend': 'Send these invitations yourself. Each link works for one business.',
  'together.done.send': 'Send to {name}',
  'together.done.notInvited': '{name} was not invited: {reason}',
  'together.done.next':
    'When the first business joins, choose the services for your shared booking page in Manage Collective.',
  'together.done.manage': 'Go to Manage Collective',
} as const;

/**
 * A collective as an invitation names it. A salon often gives its collective its own name, and "Aura
 * has invited you to join Aura" says nothing, so then it is "their collective".
 */
export function collectiveInvitedTo(host: string, collective: string | null | undefined, same = 'their collective'): string {
  const name = collective ?? '';
  return name && name.trim().toLowerCase() === host.trim().toLowerCase() ? same : name;
}
