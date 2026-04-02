import React from "react";

type IconProps = {
  name?: string;
};

function IconStub({ name }: IconProps) {
  return React.createElement("ExpoIcon", null, name ?? "icon");
}

export const Feather = IconStub;
export const MaterialIcons = IconStub;
