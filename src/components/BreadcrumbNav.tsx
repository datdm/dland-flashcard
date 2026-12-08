"use client";

import React from "react";
import Link from "next/link";
import { useLanguageSetting } from "@/hooks/useLanguageSetting";

export interface BreadcrumbItem {
  label: string;
  href?: string;
  icon?: string;
}

interface BreadcrumbNavProps {
  items: BreadcrumbItem[];
  extraQuickLinks?: { label: string; href: string; icon: string }[];
}

export default function BreadcrumbNav(_props: BreadcrumbNavProps) {
  // Breadcrumb is rendered exclusively in the top navbar (TopHeaderBar)
  return null;
}
