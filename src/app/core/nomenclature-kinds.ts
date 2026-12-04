/** Toate listele controlate gestionate în setări, în ordinea afișării. */
export const NOMENCLATURE_KINDS = [
  {
    kind: 'invitation_status',
    icon: 'pi pi-envelope',
    labelKey: 'settings.nomenclature.kinds.invitationStatus',
  },
  {
    kind: 'invitation_channel',
    icon: 'pi pi-send',
    labelKey: 'settings.nomenclature.kinds.invitationChannel',
  },
  {
    kind: 'guest_type',
    icon: 'pi pi-users',
    labelKey: 'settings.nomenclature.kinds.guestType',
  },
  {
    kind: 'side',
    icon: 'pi pi-flag',
    labelKey: 'settings.nomenclature.kinds.side',
  },
  {
    kind: 'expense_category',
    icon: 'pi pi-wallet',
    labelKey: 'settings.nomenclature.kinds.expenseCategory',
  },
  {
    kind: 'vendor_type',
    icon: 'pi pi-truck',
    labelKey: 'settings.nomenclature.kinds.vendorType',
  },
  {
    kind: 'task_category',
    icon: 'pi pi-check-square',
    labelKey: 'settings.nomenclature.kinds.taskCategory',
  },
  {
    kind: 'payment_status',
    icon: 'pi pi-credit-card',
    labelKey: 'settings.nomenclature.kinds.paymentStatus',
  },
  {
    kind: 'food_type',
    icon: 'pi pi-apple',
    labelKey: 'settings.nomenclature.kinds.foodType',
  },
  {
    kind: 'drink_type',
    icon: 'pi pi-sparkles',
    labelKey: 'settings.nomenclature.kinds.drinkType',
  },
  {
    kind: 'payer',
    icon: 'pi pi-user',
    labelKey: 'settings.nomenclature.kinds.payer',
  },
  {
    kind: 'gift_type',
    icon: 'pi pi-gift',
    labelKey: 'settings.nomenclature.kinds.giftType',
  },
  {
    kind: 'dietary_tag',
    icon: 'pi pi-heart',
    labelKey: 'settings.nomenclature.kinds.dietaryTag',
  },
  {
    kind: 'group',
    icon: 'pi pi-users',
    labelKey: 'settings.nomenclature.kinds.group',
  },
] as const;
