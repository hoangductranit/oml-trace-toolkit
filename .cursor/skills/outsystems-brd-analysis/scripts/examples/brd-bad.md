# Vendor Suspension Removal — BRD (synthetic example with deliberate defects)

## 1. Revision History
| Version | Date | Author |
|---|---|---|
| 0.1 | | |

## 2. Terminology
| Term | Definition |
|---|---|
| Suspended | Vendor cannot bid |

## 3. User Stories

US-01 Request suspension removal

As a Procurement Section Head, I want to submit a request to remove a vendor from the suspension list, so that the Director reviews it before the vendor can bid again.

The system should show an appropriate summary of the vendor.
Screen-level permissions are listed in the Permission List section.
The Section Head selects a reason. Supporting documents, if applicable.
The request is assigned to the Director (role TBC).

Acceptance Criteria
AC01: Open the form
Given I am a Procurement Section Head
When I click Request Removal
Then the request form is shown.
AC02: Submit
Given I selected a reason
When I click Submit for Approval
Then the request status becomes "Pending Director Approval".
AC02: Audit
Given any action on the request
When I open the history
Then I see the action and the user.

US-02 Director decision

As a Procurement Director, I want to approve or reject removal requests, so that removal is controlled.

When the Director approves, a penalty of USD 2,500 is waived and the vendor is notified within 3 working days.
The page loads fast.
Where possible, the summary must load faster than the current system.
The system shall be able to export the list and shall notify the Director.
It shall support all document types, including but not limited to PDF.
The vendor shall not be notified twice.
Rejected requests move to status "Rejected by Director"; returned requests move to status "Returned for more info".
Later the request status is shown as "Returned for More Information".

Acceptance Criteria
AC02: Approve
Given a request is pending
When the Director approves
Then the vendor becomes eligible and NTF-SUP-009 is sent.
AC03: Reject
Given a request is pending
When the Director rejects with a comment
Then the request is closed.

US-03 Inform buyers

As a Buyer, I want to see a message when a vendor was reinstated, so that I know its history.

Table 1 – Statuses
Table 3 – Notifications

The full notification list follows in the next email… [Message clipped]
