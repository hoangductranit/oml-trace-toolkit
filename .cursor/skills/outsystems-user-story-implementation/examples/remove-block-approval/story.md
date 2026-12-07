# Remove Block Approval — story set (anonymized example)

A social-support agency blocks rejected applicants from reapplying for a period. Today an authorized user removes the block directly from the "Awaiting Reapplication" list. The business wants a two-step approval.

## US-01 Request to remove a reapplication block

**Summary**: As a Regular Application Section Head, I want to submit a request to remove an applicant from the block list, so that the Regular Application Director reviews and approves it before the applicant can reapply.

**Actors**
- Primary: Regular Application Section Head
- Secondary: Regular Application Director (receives the request)

**Preconditions**
- The applicant is in "Awaiting Reapplication" (blocked).
- No other remove-block request for this applicant is Pending Director Approval or Returned for More Information.

**Trigger**
- The Section Head clicks "Request to Remove Block" on the applicant's row in the existing Awaiting Reapplication list.

**Basic Flow**
1. The system shows the applicant summary (name, national ID, application number, block start and end dates, original block reason).
2. The Section Head selects a Reason for Removal (mandatory) from the active reasons.
3. The Section Head may enter a justification and attach PDF/JPG/PNG files up to 5 MB each.
4. The Section Head clicks "Submit for Approval" and confirms.
5. The system creates the request with number RBR-<year>-<5 digits>, status "Pending Director Approval", assigned to the Regular Application Director role.
6. The system adds "Submitted" to the request history.
7. The applicant stays blocked.

**Business Rules**
- BR-01: Only users with a role configured as "can submit" may create a request.
- BR-02: One open request per applicant.
- BR-03: The existing "Remove Block" button stays available.

**Exception Handling**
- If saving fails, the system shows an error, keeps the entered data and creates nothing.

**Acceptance Criteria**
- AC1: Given I am a Section Head and the applicant is under Awaiting Reapplication, When I click "Request to Remove Block", Then the request form shows the applicant summary.
- AC2: Given I am creating a request, When I submit without a Reason for Removal, Then the request is not created and an inline message asks me to select a reason.
- AC3: Given I selected a valid reason, When I submit for approval, Then the status is "Pending Director Approval", the request is assigned to the Director and the applicant remains blocked.
- AC4: Given any action on a request, When I view its history, Then I see the action, user, date and time, comment and status change, newest first.
- AC5: Given I do not have a submit role, When I open the list, Then I do not see "Request to Remove Block" and a direct call is refused.
- AC6: Given my language is Arabic or English, When the form and the history are shown, Then all labels, statuses and messages appear in that language (Arabic right-to-left).

## US-02 Decide on a remove-block request

**Summary**: As a Regular Application Director, I want to approve, reject or send back remove-block requests, so that removal from the block list is controlled and authorized.

**Actors**
- Primary: Regular Application Director
- Secondary: Regular Application Section Head (owner)

**Preconditions**
- The request is "Pending Director Approval".

**Trigger**
- The Director clicks "Director Review" on the applicant's row.

**Basic Flow**
1. The system shows the applicant summary, the request details, attachments and history.
2. The Director chooses Approve, Reject or Send Back for More Information and confirms.
3. Approve: the system removes the block with the same logic as the existing "Remove Block" action, sets the request to "Approved" and records the approver and time.
4. Reject: comment mandatory; the request becomes "Rejected"; the applicant stays blocked.
5. Send back: comment mandatory; the request becomes "Returned for More Information" and goes back to the Section Head, who can update it and click "Resubmit for Approval" (status back to "Pending Director Approval").

**Business Rules**
- BR-04: Only users with a role configured as "can decide" may decide.
- BR-05: A decided request cannot be decided again.

**Acceptance Criteria**
- AC1: Given a request is Pending Director Approval, When the Director approves and confirms, Then the block is removed, the applicant is Eligible to Reapply and the request is Approved.
- AC2: Given a request is Pending Director Approval, When the Director rejects without a comment, Then the decision is refused with an inline message.
- AC3: Given a request is Pending Director Approval, When the Director sends it back with a comment, Then it is Returned for More Information to the Section Head and the applicant remains blocked.
- AC4: Given a request was returned, When the Section Head updates it and resubmits, Then it is Pending Director Approval again and the previous comments stay in the history.
- AC5: Given I am not a Director, When I open the request, Then I do not see the decision panel and a direct call is refused.
