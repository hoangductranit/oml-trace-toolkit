# Vendor Suspension Removal — BRD (synthetic clean example)

## 1. Terminology
| Term | Definition |
|---|---|
| Removal request | A request to lift a vendor's suspension |
| Pending Director Approval | Request status while the Director decides |

## 2. Notifications
NTF-01 Request submitted: email to the Director group, in both languages.
NTF-02 Request decided: email to the requester, in both languages.

## 3. User Stories

US-01 Request suspension removal

As a Procurement Section Head, I want to submit a request to remove a vendor from the suspension list, so that the Director reviews it before the vendor can bid again.

Basic flow: the Section Head opens a suspended vendor, picks a reason from the reason list, adds a comment and submits the request for approval. The system sends NTF-01.

Acceptance Criteria
AC01: Submit with a reason
Given I am a Procurement Section Head and the vendor is suspended
When I submit the request for approval with a reason
Then the request status becomes "Pending Director Approval" and the vendor stays suspended.
AC02: Reason is mandatory
Given I am creating a request
When I submit the request without a reason
Then the request is not submitted and the message "Select a reason." is shown.
AC03: Other roles
Given I am a Buyer
When I open a suspended vendor
Then the request removal action is not available to me.

US-02 Director decision

As a Procurement Director, I want to approve or reject removal requests, so that removal is controlled.

Acceptance Criteria
AC01: Approve
Given a request is "Pending Director Approval"
When I approve it
Then the vendor is reinstated, the request status becomes "Approved" and the system sends NTF-02.
AC02: Reject needs a comment
Given a request is "Pending Director Approval"
When I reject it without a comment
Then the rejection is refused with the message "Add a comment to reject."
