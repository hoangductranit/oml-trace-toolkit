US-21 Send the upload link

As a Case Officer, I want to send the upload link to the individual, so that they can upload the requested document.

Actors
- Primary: Case Officer

Preconditions
- The request is Pending.

Trigger
- The Case Officer opens the request.

Basic Flow
1. The system shows the individual (sample: Jane Roe, jane.roe@mailbox.net, +971 50 123 4567, 784-1990-1234567-1).
2. The Case Officer sends the link.

Business Rules
- BR-01: Only the request owner may send the link.

Acceptance Criteria
- AC1: Given a Pending request, When the owner sends the link, Then the status is Sent if the SMS is delivered or SMS Failed otherwise.
- AC2: Given I am not the owner, When I open the request, Then I do not see the send action and a direct call is refused.
