-- Migrarea 0003: indexuri pentru cheile străine folosite frecvent.

CREATE INDEX idx_guests_guest_type ON guests (guest_type_id);

CREATE INDEX idx_guests_side ON guests (side_id);

CREATE INDEX idx_invitations_status ON invitations (status_id);

CREATE INDEX idx_invitations_channel ON invitations (channel_id);