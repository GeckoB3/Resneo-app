/**
 * Collective client sharing: every word a person reads, the same as the web's
 * (Docs/collective-client-sharing-plan.md §1A.3 rule 3).
 *
 * GENERATED from the web's src/lib/linked-accounts/client-sharing-copy.ts by
 * `npm run copy:client-sharing` in the web repo. Do not edit by hand: change the web table and run
 * the script, which also updates cs-copy.sha256 here, which client-sharing-copy.test.ts checks.
 */
export const CLIENT_SHARING_COPY = {
  // The one reassurance (P4), said once per screen that changes lists.
  'cs.safe': 'Nothing is deleted. Every business keeps its own record of each client.',
  'cs.whatShared':
    'Shared: contact details, marketing choices, tags, alerts and notes. Never shared: treatment records, forms, documents, payments or loyalty.',

  // Creating a collective (§1A.2 step 1).
  'cs.create.label': 'Share client lists',
  'cs.create.help': 'Your businesses see one client list. Nothing is deleted.',

  // Joining (§1A.2 step 2).
  'cs.join.title': 'Share client lists?',
  'cs.join.body1': 'Clients of the businesses here would be one list for you too.',
  'cs.join.body2':
    'Your clients are shared with them, and theirs with you: contact details, tags and alerts. It keeps itself up to date.',
  'cs.join.share': 'Share now',
  'cs.join.notNow': 'Not now',
  'cs.join.required': 'Choose Share now or Not now to carry on.',
  'cs.join.started':
    'You now share clients with this collective. Manage Collective, Clients shows who with and how your lists are coming together.',

  // The Clients tab on Manage Collective (§1A.2 step 3).
  'cs.tab.label': 'Clients',
  'cs.tab.switch': 'Share clients with this collective',
  'cs.tab.switchHelp': 'Your businesses see one client list. Nothing is deleted.',
  'cs.tab.sharingWith': 'Sharing with',
  'cs.tab.changeWho': 'Change who you share with',
  'cs.tab.changeWhoHelp': 'Untick a business to stop sharing with it. You both keep every client you already have.',
  'cs.tab.askFirst': 'Ask me before clients are matched',
  'cs.tab.askFirstHelp':
    'Off: clear matches (the same email, client account, or name and phone) are linked for you, and others wait in Clients to check. On: every match waits for you there.',
  'cs.tab.counts': '{here} clients here, {fromOthers} from the other businesses, {inBoth} in both.',
  'cs.tab.upToDate': 'Up to date.',
  'cs.tab.arriving': '{count} changes still arriving.',
  'cs.tab.progress': 'Bringing your lists together, about {minutes} minutes.',
  'cs.tab.progressSoon': 'Bringing your lists together, almost done.',
  'cs.tab.progressLabel': 'Bringing lists together: {done} of {total}',
  'cs.tab.offer': 'Offer shared client lists',
  'cs.tab.offerHelp': 'Each business decides for itself. Nobody shares until they say yes.',
  'cs.tab.askEveryone': 'Ask everyone to share',
  'cs.tab.asked': 'We asked {count} businesses. Each one says yes for itself.',
  'cs.tab.askedOne': 'We asked 1 business. It says yes for itself.',
  'cs.tab.notOffered': 'Your collective does not share client lists yet. Your host can offer it here.',
  'cs.tab.notOfferedHost': 'Switch on Offer shared client lists, and each business can choose to share one client list.',
  'cs.tab.youAreOff': 'You are not sharing your clients. Switch on to see one client list.',
  'cs.tab.bringTogether': 'Bring together',
  'cs.tab.help': 'How shared clients work',
  'cs.tab.offerOff.title': 'Stop shared client lists for everyone?',
  'cs.tab.offerOff.body': 'Every business stops sharing. Each business keeps every client it has today.',
  'cs.tab.offerOff.confirm': 'Stop for everyone',
  'cs.tab.hostHeading': 'Host',
  'cs.tab.askConfirm.title': 'Ask every business to share clients?',
  'cs.tab.askConfirm.body': 'Each business that has not answered gets a notice. Nobody shares until they say yes.',
  'cs.tab.askConfirm.confirm': 'Ask them',
  'cs.state.sharing': 'Sharing',
  'cs.state.waiting': 'Waiting for {venue} to say yes',
  'cs.state.waitingYou': 'Waiting for you',
  'cs.state.waitingStart': 'Waiting for {venue} to bring their list together',
  'cs.state.notSharing': 'Not sharing',
  'cs.state.paused': 'Paused for now. It starts again by itself.',
  'cs.state.leftOut': 'Not sharing (left out)',

  // Bringing the lists together (§1A.2 step 4).
  'cs.start.title': 'Bring your client lists together?',
  'cs.start.yours': '{venue} has {count} clients.',
  'cs.start.other': '{venue} has {count}.',
  'cs.start.inBoth': '{count} people are clients of both, so we will link their records.',
  'cs.start.inBothOne': '1 person is a client of both, so we will link their records.',
  'cs.start.toAdd': 'The other {count} will be added to your list.',
  'cs.start.toAddOne': 'The other 1 will be added to your list.',
  'cs.start.toCheck': '{count} need a quick check first.',
  'cs.start.toCheckOne': '1 needs a quick check first.',
  'cs.start.confirm': 'Bring together',
  'cs.start.cancel': 'Cancel',
  'cs.start.nobody': 'Nobody else is sharing yet. Your clients are shared as soon as another business says yes.',
  'cs.start.counting': 'Counting your clients',
  'cs.progress.done': 'Done. Your list now has {count} clients.',

  // "What needs you" and the bell (§1A.2 step 0, P7).
  'cs.todo.asked': '{venue} asked your collective to share clients.',
  'cs.todo.check': '{count} clients to check',
  'cs.todo.checkOne': '1 client to check',
  'cs.todo.share': 'Share now',
  'cs.todo.notNow': 'Not now',
  'cs.todo.open': 'Check them',

  // Clients list and a client's screen (§1A.2 step 5).
  'cs.contact.nudge': 'Your collective can share one client list, so everyone sees every client.',
  // The host, before sharing is offered (discoverability plan §2.1, §2.2).
  'cs.host.prompt':
    "Your collective's businesses can share one client list, so everyone sees every client and their visits. Each business decides for itself.",
  'cs.host.setUp': 'Set it up',
  'cs.host.notNow': 'Not now',
  'cs.offer.title': 'Share client lists in this collective?',
  'cs.offer.body':
    'Your clients are shared with the businesses that say yes, and theirs with you: contact details, tags and alerts. Nothing is deleted. Each business decides for itself.',
  'cs.offer.confirm': 'Share and ask everyone',
  'cs.offer.done': 'You are sharing. We asked {count} businesses to share too.',
  'cs.offer.doneOne': 'You are sharing. We asked 1 business to share too.',
  'cs.offer.doneNone': 'You are sharing your clients with this collective.',
  // The import, in a collective (§2.3).
  'cs.import.offer':
    'Your collective can share one client list. If the other businesses already have these clients, sharing links them instead of keeping separate copies.',
  'cs.import.offerLink': 'Set up shared clients',
  'cs.import.on': 'Clients your collective already shares will be linked to the matching records, not added twice.',
  // The collective booking search, for businesses that do not share (§2.4).
  'cs.search.copyNote': 'Booking one of these clients copies their name, email and phone to the business you book with.',
  'cs.search.shareLink': 'To keep one record for everyone, share client lists.',
  'cs.contact.nudgeAction': 'Turn it on',
  'cs.contact.nudgeDismiss': 'Not now',
  'cs.contact.banner': '{count} clients to check',
  'cs.contact.bannerOne': '1 client to check',
  'cs.contact.alsoAt': 'Also a client of {venues}',
  'cs.contact.sharedUntil': 'Shared while in {collective} until {date}',
  'cs.contact.across': 'Across the collective',
  'cs.contact.acrossVisits': '{count} visits',
  'cs.contact.acrossVisitOne': '1 visit',
  'cs.contact.acrossLast': 'Last visit {date}',
  'cs.contact.acrossNever': 'No visits yet',
  'cs.contact.acrossServices': 'Had: {services}',
  'cs.contact.acrossNoShows': '{count} no-shows',
  'cs.contact.acrossNoShowOne': '1 no-show',
  // Imported history, counted once however many businesses imported the same list (collective
  // visits plan §3.5), and the person's upcoming visits at the other businesses (§4).
  'cs.contact.importedVisits': 'Before ResNeo: {count} visits, imported',
  'cs.contact.importedVisitOne': 'Before ResNeo: 1 visit, imported',
  'cs.contact.importedVisitsFrom': 'Before ResNeo: {count} visits, from {sources} imported lists',
  'cs.contact.upcoming': 'Upcoming at other businesses',
  'cs.contact.upcomingWith': 'with {name}',
  'cs.contact.upcomingMore': 'And {count} more at other businesses',
  'cs.contact.upcomingMoreOne': 'And 1 more at another business',
  'cs.contact.nextAt': '{when} at {venue}',
  'cs.contact.cardWaiting': 'Waiting for card',
  'cs.contact.cardProtected': 'Protected',
  'cs.contact.cardNotNeeded': 'Card not needed',
  'cs.contact.cardCharged': 'Fee charged',
  'cs.contact.alertFrom': 'Added at {venue}',

  // A booking for a shared client who is new to this business but has visited a partner, or has
  // visits imported there ("Booking surfaces", collective-visits-and-upcoming-plan.md).
  'cs.booking.firstHere': 'First visit here',
  'cs.booking.firstAt': 'First visit at {venue}',
  'cs.booking.elsewhere': '{count} visits at other businesses',
  'cs.booking.elsewhereOne': '1 visit at another business',
  'cs.booking.newHere': 'New here',
  'cs.contact.different': 'Unlink',
  'cs.contact.differentHelp':
    'Unlinks this client from the record at {venues}. Each business keeps its own record. Nothing is deleted.',
  'cs.contact.separated': 'Unlinked. Nothing was deleted.',

  // Clients to check (§1A.2 step 6).
  'cs.check.title': 'Clients to check',
  'cs.check.question': 'Is this the same person?',
  'cs.check.position': '{n} of {total}',
  'cs.check.reason.same_email': 'Same email.',
  'cs.check.reason.same_login': 'Same client account.',
  'cs.check.reason.same_phone_name': 'Same phone number and name.',
  'cs.check.reason.same_phone': 'Same phone number.',
  'cs.check.reason.same_name_email': 'Same name and a similar email.',
  'cs.check.reason.same_before': 'The same person when you shared before.',
  'cs.check.reason.same_phone_name_other_email': 'Same phone number and name, but a different email on each.',
  'cs.check.same': 'Link records',
  'cs.check.different': 'Keep separate',
  'cs.check.linkHelp':
    'Each business keeps its own record. Linking only keeps contact details and marketing choices in step.',
  'cs.check.linkTo': 'Link to this one',
  'cs.check.neither': 'Neither, keep separate',
  'cs.check.keepAll': 'Keep all separate ({count})',
  'cs.check.keepAll.title': 'Keep {count} likely matches separate?',
  'cs.check.keepAll.body':
    'Each pair is remembered as two different people, so you are not asked again, and each client is shared as a client of their own. This cannot be undone here. If two of your records turn out to be one person, you can merge them in your client list.',
  'cs.check.keepAll.confirm': 'Keep them separate',
  'cs.check.keepAll.done': 'Kept {count} separate.',
  'cs.check.keepAll.partial': 'Kept {count} separate. {left} more are left: press again for the rest.',
  'cs.check.skip': 'Not sure, skip',
  'cs.check.twoHere': '{name} at {venue} matches two of your records. Which one is them?',
  'cs.check.mergeFirst': 'These two are one person at your business: merge them',
  'cs.check.change': '{venue} changed {name}’s {field} to {value}. Yours is {current}.',
  'cs.check.useNew': 'Use new',
  'cs.check.keepMine': 'Keep mine',
  'cs.check.emailTaken': '{venue} gave {name} the email {value}, but another of your clients already has it.',
  'cs.check.mergeThem': 'Merge your two records',
  'cs.check.joinAll': 'Link all likely matches ({count})',
  'cs.check.joinAll.title': 'Link {count} likely matches?',
  'cs.check.joinAll.body':
    'Each business keeps its own record. Linking only keeps contact details and marketing choices in step. You can undo this for 24 hours.',
  'cs.check.joinAll.confirm': 'Link them',
  'cs.check.joinAll.done': 'Linked {count} matches.',
  'cs.check.joinAll.partial':
    'Linked {count} matches. {left} more could not be linked in one go, because one record would match two people. Answer those one at a time.',
  'cs.check.undo': 'Undo',
  'cs.check.undone': 'Unlinked them again. Nothing was deleted.',
  'cs.check.empty': 'No clients to check.',
  'cs.check.blank': 'blank',
  'cs.check.field.first_name': 'first name',
  'cs.check.field.last_name': 'last name',
  'cs.check.field.email': 'email',
  'cs.check.field.phone': 'phone',
  'cs.check.field.address_line1': 'address',
  'cs.check.field.customer_profile_notes': 'notes',
  'cs.check.field.dietary_preferences': 'dietary notes',
  'cs.check.decided': 'Someone at your collective already answered this one.',
  'cs.check.adminOnly': 'Only owners and admins can check shared clients.',
  'cs.check.back': 'Back to your clients',
  'cs.check.paused': 'Sharing with this business is paused, so this one can wait. It comes back when sharing starts again.',

  // Leaving, removing, ending, stopping (§1A.2 step 7).
  'cs.leave.paragraph':
    'Your bookings, payments and everything else stay yours. You will keep all {count} shared clients, with their details and marketing choices exactly as they are today.',
  'cs.leave.othersKeep': '{venues} keep the clients you shared.',
  'cs.leave.othersKeepOne': '{venue} keeps the clients you shared.',
  'cs.leave.remove': '{venue} keeps every client it holds today, and so do you. Sharing between you stops.',
  'cs.leave.end': 'Every business keeps every client it holds today. Sharing stops.',
  'cs.stop.title': 'Stop sharing clients?',
  'cs.stop.body':
    'You will keep all {count} shared clients, with their details and marketing choices exactly as they are today. The other businesses keep the clients you shared. From now on, changes stop travelling between you.',
  'cs.stop.confirm': 'Stop sharing',
  'cs.stop.excludeTitle': 'Stop sharing with {venue}?',
  'cs.stop.excludeBody':
    'You both keep every client you already have. From now on, new clients and changes stop travelling between you.',
  'cs.stop.done': 'Sharing stopped. You kept every client.',

  // Erasure (§1A.2 step 8, §10).
  'cs.erase.also': 'Also held by {venues}.',
  'cs.erase.alsoHelp': 'They keep their own records. We will tell them this client asked to be erased here.',

  // Bell notices.
  'cs.notice.erased.title': 'A shared client was erased at {venue}',
  'cs.notice.erased.body':
    '{name} asked {venue} to erase their details. Your own record is unchanged. If they asked you too, erase it from their client screen.',
  'cs.notice.asked.title': '{venue} asked your collective to share clients',
  'cs.notice.asked.body':
    'One client list for every business, kept up to date for you. Nothing is deleted. Open Manage Collective, then Clients, to answer.',
  'cs.notice.joined.title': '{venue} joined and now shares clients with you',
  'cs.notice.joined.body':
    'Their clients are arriving in your list. To change who you share with, open Manage Collective, then Clients.',
  'cs.notice.started.title': '{venue} now shares clients with you',
  'cs.notice.started.body': 'Their clients are arriving in your list now.',
  'cs.notice.stopped.title': '{venue} stopped sharing clients with you',
  'cs.notice.stopped.body': 'You keep every client you already had.',
  'cs.notice.ended.title': 'Shared client lists ended in {collective}',
  'cs.notice.ended.body': 'You keep every client you already had.',

  'cs.error.generic': 'We could not save that. Please try again.',
  'cs.error.retry': 'Try again',
} as const;

export type ClientSharingCopyId = keyof typeof CLIENT_SHARING_COPY;

export function clientSharingCopy(
  id: ClientSharingCopyId,
  params: Record<string, string | number | null | undefined> = {},
): string {
  return CLIENT_SHARING_COPY[id].replace(/\{(\w+)\}/g, (whole, key: string) => {
    const value = params[key];
    return value === undefined || value === null || value === '' ? whole : String(value);
  });
}

/** "1,240": counts read the way people say them. */
export function formatClientCount(n: number): string {
  return new Intl.NumberFormat('en-GB').format(Math.max(0, Math.round(n)));
}
