import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_STAFF_ACCOUNTS } from "../../../../../../shared/auth/staffAuthClient";
import { adminContactSmsClient } from "../../../../lib/admin-contact-sms-client";
import type { ContactGroup, ContactImport, ContactsResult, ContactSmsBatch } from "../../../../lib/admin-contact-sms-client";
import { ADMIN, renderWithStaff, signInAs } from "../../bulkCalls/components/bulkCallTestSupport";
import { ContactGroupsTab } from "./ContactGroupsTab";
import { ContactSendTab } from "./ContactSendTab";
import { ContactImportsTab } from "./ContactImportsTab";
import { ContactsTab } from "./ContactsTab";

vi.mock("../../../../lib/admin-contact-sms-client", () => ({
  adminContactSmsClient: {
    listGroups: vi.fn(),
    createGroup: vi.fn(),
    renameGroup: vi.fn(),
    deleteGroup: vi.fn(),
    removeMember: vi.fn(),
    listImports: vi.fn(),
    uploadImport: vi.fn(),
    listImportRows: vi.fn(),
    listContacts: vi.fn(),
    listTemplates: vi.fn(),
    listBatches: vi.fn(),
    startBatch: vi.fn(),
    createContact: vi.fn(),
    updateContact: vi.fn(),
    deleteContact: vi.fn(),
  },
}));

const client = vi.mocked(adminContactSmsClient);
const DEVELOPER = MOCK_STAFF_ACCOUNTS.find((account) => account.role === "developer")!;
const adil = { id: "s1", role: "developer", name: "Adil" };

afterEach(() => {
  Object.values(client).forEach((fn) => fn.mockReset());
});

function group(overrides: Partial<ContactGroup> = {}): ContactGroup {
  return { id: "g1", name: "Olayan", memberCount: 2, createdBy: adil, createdAt: "2026-12-02T09:00:00Z", updatedAt: "2026-12-02T09:00:00Z", ...overrides };
}

function upload(overrides: Partial<ContactImport> = {}): ContactImport {
  return {
    id: "imp-1",
    sourceFilename: "shortlist.xlsx",
    group: { id: "g1", name: "Olayan" },
    totalRows: 3,
    validRows: 2,
    invalidRows: 1,
    newContacts: 2,
    createdBy: adil,
    createdAt: "2026-12-02T09:00:00Z",
    ...overrides,
  };
}

function contactsResult(overrides: Partial<ContactsResult> = {}): ContactsResult {
  return {
    contacts: [
      { id: "c1", mobileNumber: "+923001112222", fullName: "Ali Khan", campaignName: "Olayan", groups: [{ id: "g1", name: "Olayan" }], smsState: "not_sent" },
      { id: "c2", mobileNumber: "+923003334444", groups: [{ id: "g1", name: "Olayan" }, { id: "g2", name: "Drivers" }], smsState: "not_sent" },
    ],
    pagination: { page: 1, perPage: 50, totalCount: 2, totalPages: 1 },
    summary: { matching: 2, sent: 0, remaining: 2, missingName: 0 },
    campaigns: ["Olayan"],
    batchLimit: 500,
    perMinute: 20,
    ...overrides,
  };
}

function batch(overrides: Partial<ContactSmsBatch> = {}): ContactSmsBatch {
  return {
    id: "b1",
    messageCode: "registered",
    workflowStageCode: null,
    filters: {},
    requestedLimit: 2,
    selectedCount: 2,
    counts: { pending: 0, sent: 2, failed: 0, skipped: 0 },
    sendIntervalSeconds: 3,
    sendsUntil: "2026-12-02T09:00:03Z",
    createdBy: adil,
    createdAt: "2026-12-02T09:00:00Z",
    ...overrides,
  };
}

describe("ContactGroupsTab", () => {
  it("creates, renames and deletes groups, and opens one to see its members", async () => {
    const onOpenGroup = vi.fn();
    client.listGroups.mockResolvedValue([group()]);
    client.createGroup.mockResolvedValue(group({ id: "g2", name: "Drivers", memberCount: 0 }));
    client.renameGroup.mockResolvedValue(group({ name: "Olayan Dec" }));
    client.deleteGroup.mockResolvedValue(undefined);
    renderWithStaff(await signInAs(DEVELOPER), <ContactGroupsTab onOpenGroup={onOpenGroup} />);

    expect(await screen.findByText("Adil (Developer)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add new group" }));
    const newGroup = await screen.findByRole("dialog");
    fireEvent.change(within(newGroup).getByLabelText("Group name"), { target: { value: "Drivers" } });
    fireEvent.click(within(newGroup).getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(client.createGroup).toHaveBeenCalledWith("Drivers"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Rename" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Group name"), { target: { value: "Olayan Dec" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(client.renameGroup).toHaveBeenCalledWith("g1", "Olayan Dec"));

    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    const confirm = await screen.findByRole("dialog");
    expect(within(confirm).getByText(/Its 2 contacts stay in the contact book/)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(client.deleteGroup).toHaveBeenCalledWith("g1"));

    fireEvent.click(screen.getByRole("button", { name: "View members" }));
    expect(onOpenGroup).toHaveBeenCalledWith("g1");
  });

  it("shows a forbidden state to staff without send_contact_sms", async () => {
    client.listGroups.mockRejectedValue({ code: "FORBIDDEN" });
    renderWithStaff(await signInAs(ADMIN), <ContactGroupsTab onOpenGroup={vi.fn()} />);

    expect(await screen.findByText("Access restricted")).toBeInTheDocument();
  });
});

describe("ContactImportsTab", () => {
  it("imports a file into a group made in the pop-up and shows each import's report", async () => {
    client.listGroups.mockResolvedValueOnce([group()]).mockResolvedValue([group(), group({ id: "g3", name: "Drivers Dec", memberCount: 0 })]);
    client.createGroup.mockResolvedValue(group({ id: "g3", name: "Drivers Dec", memberCount: 0 }));
    client.listImports.mockResolvedValue([upload()]);
    client.uploadImport.mockResolvedValue(upload({ group: { id: "g3", name: "Drivers Dec" } }));
    client.listImportRows.mockResolvedValue({
      rows: [{ rowNumber: 4, mobileNumber: "12345", status: "invalid", errorCode: "mobile_number_invalid" }],
      pagination: { page: 1, perPage: 50, totalCount: 1, totalPages: 1 },
    });
    renderWithStaff(await signInAs(DEVELOPER), <ContactImportsTab onOpenGroup={vi.fn()} />);

    expect(await screen.findByText("shortlist.xlsx")).toBeInTheDocument();
    const file = new File(["x"], "drivers.xlsx", { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    fireEvent.change(screen.getByLabelText("Contact file"), { target: { files: [file] } });
    const submit = screen.getByRole("button", { name: "Import" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "New group" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Group name"), { target: { value: "Drivers Dec" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Create group" }));
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Add to group" })).toHaveValue("g3"));
    fireEvent.click(submit);

    await waitFor(() => expect(client.uploadImport).toHaveBeenCalledWith(file, { groupId: "g3" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Drivers Dec");

    fireEvent.click(screen.getByRole("button", { name: "Report" }));
    expect(await screen.findByText("Not a mobile number")).toBeInTheDocument();
    expect(client.listImportRows).toHaveBeenCalledWith("imp-1", { status: "invalid", page: 1, pageSize: 50 });
  });

  it("imports into an existing group", async () => {
    client.listGroups.mockResolvedValue([group()]);
    client.listImports.mockResolvedValue([]);
    client.uploadImport.mockResolvedValue(upload());
    renderWithStaff(await signInAs(DEVELOPER), <ContactImportsTab onOpenGroup={vi.fn()} />);

    await screen.findByText("No imports yet");
    const file = new File(["x"], "a.csv", { type: "text/csv" });
    fireEvent.change(screen.getByLabelText("Contact file"), { target: { files: [file] } });
    fireEvent.change(screen.getByRole("combobox", { name: "Add to group" }), { target: { value: "g1" } });
    fireEvent.click(screen.getByRole("button", { name: "Import" }));

    await waitFor(() => expect(client.uploadImport).toHaveBeenCalledWith(file, { groupId: "g1" }));
  });
});

describe("ContactSendTab", () => {
  async function renderSend(groupIds: string[] = [], onGroupsChange = vi.fn()) {
    client.listGroups.mockResolvedValue([group(), group({ id: "g2", name: "Drivers", memberCount: 1 })]);
    client.listTemplates.mockResolvedValue([{ messageCode: "registered", locales: ["en", "ur"], variables: [] }]);
    client.listBatches.mockResolvedValue([batch()]);
    client.listContacts.mockResolvedValue(contactsResult());
    renderWithStaff(await signInAs(DEVELOPER), <ContactSendTab groupIds={groupIds} onGroupsChange={onGroupsChange} />);
    await screen.findByText("Ali Khan");
    return onGroupsChange;
  }

  it("filters by the chosen groups and lists each contact's groups and the SMS already sent", async () => {
    const onGroupsChange = await renderSend(["g1"]);

    expect(client.listContacts).toHaveBeenCalledWith(expect.objectContaining({ groupIds: ["g1"], sent: "not_sent", page: 1 }));
    expect(screen.getByText("Olayan, Drivers")).toBeInTheDocument();
    expect(screen.getByText("2 sent · 0 waiting · 0 not sent")).toBeInTheDocument();

    const groupsField = screen.getByRole("button", { name: "Groups" });
    expect(groupsField).toHaveTextContent("Olayan");
    fireEvent.click(groupsField);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search groups" }), { target: { value: "driv" } });
    expect(screen.queryByRole("checkbox", { name: /Olayan/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Drivers/ }));
    expect(onGroupsChange).toHaveBeenCalledWith(["g1", "g2"]);
  });

  it("sends the message to everyone still to send to, in the chosen language", async () => {
    client.startBatch.mockResolvedValue(batch());
    await renderSend(["g1"]);

    fireEvent.change(screen.getByRole("combobox", { name: "Message" }), { target: { value: "registered" } });
    await waitFor(() => expect(screen.getByRole("combobox", { name: "Language" })).toHaveValue("ur"));
    fireEvent.click(await screen.findByRole("button", { name: "Send SMS to 2" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Start sending" }));

    await waitFor(() =>
      expect(client.startBatch).toHaveBeenCalledWith(
        expect.objectContaining({ messageCode: "registered", locale: "ur", limit: 2, groupIds: ["g1"], contactIds: undefined })
      )
    );
  });

  it("sends only to the ticked contacts, and removes a contact from the single chosen group", async () => {
    client.startBatch.mockResolvedValue(batch({ selectedCount: 1 }));
    client.removeMember.mockResolvedValue(undefined);
    await renderSend(["g1"]);

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Ali Khan" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Message" }), { target: { value: "registered" } });
    fireEvent.click(await screen.findByRole("button", { name: "Send SMS to 1" }));
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Start sending" }));
    await waitFor(() => expect(client.startBatch).toHaveBeenCalledWith(expect.objectContaining({ contactIds: ["c1"], limit: 1 })));

    fireEvent.click(screen.getAllByRole("button", { name: "Remove from group" })[1]);
    await waitFor(() => expect(client.removeMember).toHaveBeenCalledWith("g1", "c2"));
  });
});

describe("ContactsTab", () => {
  async function renderContacts(groupIds: string[] = [], onGroupsChange = vi.fn()) {
    client.listGroups.mockResolvedValue([group(), group({ id: "g2", name: "Drivers" })]);
    renderWithStaff(await signInAs(DEVELOPER), <ContactsTab groupIds={groupIds} onGroupsChange={onGroupsChange} />);
    await screen.findByText("Ali Khan");
  }

  const dialog = () => screen.getByRole("dialog");
  const type = (label: string, value: string) => fireEvent.change(within(dialog()).getByLabelText(label), { target: { value } });

  it("shows every value in full and filters by name or number", async () => {
    client.listContacts.mockResolvedValue(
      contactsResult({
        contacts: [{ id: "c1", mobileNumber: "+923001112222", fullName: "Ali Khan", cnic: "35202-1234567-1", passportNumber: "AB1234567", groups: [] }],
      })
    );
    await renderContacts();

    expect(screen.getByText("+923001112222")).toBeInTheDocument();
    expect(screen.getByText("35202-1234567-1")).toBeInTheDocument();
    expect(screen.getByText("AB1234567")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search"), { target: { value: "ali" } });

    await waitFor(() =>
      expect(client.listContacts).toHaveBeenLastCalledWith(expect.objectContaining({ search: "ali", sent: "all" }))
    );
  });

  it("adds a contact needing only the mobile number, into the group being viewed", async () => {
    client.listContacts.mockResolvedValue(contactsResult());
    client.createContact.mockResolvedValue(contactsResult().contacts[0]);
    await renderContacts(["g1"]);

    fireEvent.click(screen.getByRole("button", { name: "Add contact" }));
    expect(within(dialog()).getByRole("button", { name: "Save" })).toBeDisabled();
    type("Mobile number", "0300 7654321");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(client.createContact).toHaveBeenCalledWith({
        mobileNumber: "0300 7654321",
        fullName: "",
        cnic: "",
        passportNumber: "",
        campaignName: "",
        groupIds: ["g1"],
      })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("edits a contact, keeping the pop-up open with the reason when it is refused", async () => {
    client.listContacts.mockResolvedValue(contactsResult());
    client.updateContact.mockRejectedValueOnce({ code: "VALIDATION_FAILED", message: "This number is already in your contacts." });
    client.updateContact.mockResolvedValueOnce(contactsResult().contacts[0]);
    await renderContacts();

    fireEvent.click(screen.getByRole("button", { name: "Edit Ali Khan" }));
    expect(within(dialog()).getByLabelText("Mobile number")).toHaveValue("+923001112222");
    type("Name", "Ali Raza");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));
    expect(await within(dialog()).findByText("This number is already in your contacts.")).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(client.updateContact).toHaveBeenLastCalledWith("c1", expect.objectContaining({ fullName: "Ali Raza", campaignName: "Olayan", groupIds: ["g1"] }));
  });

  it("deletes a contact only after confirming", async () => {
    client.listContacts.mockResolvedValue(contactsResult());
    client.deleteContact.mockResolvedValue(undefined);
    await renderContacts();

    fireEvent.click(screen.getByRole("button", { name: "Delete +923003334444" }));
    expect(client.deleteContact).not.toHaveBeenCalled();
    expect(within(dialog()).getByText(/\+923003334444 will be removed/)).toBeInTheDocument();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(client.deleteContact).toHaveBeenCalledWith("c2"));
  });
});
