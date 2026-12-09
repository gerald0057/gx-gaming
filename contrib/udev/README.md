# Linux Vendor HID 访问规则

`70-gx-gaming.rules` 匹配当前鼠标 `A700:1002` 的 USB 接口 `01`（Vendor HID、usage `00FF:0001`），通过 `uaccess` 授予本机当前活动桌面用户读写权限。该文件应安装在 `73-seat-late.rules` 之前。

## 安装

在本机终端执行：

```sh
sudo install -m 0644 /home/zhuhy/workspace/projects/ideas/gx-gaming/contrib/udev/70-gx-gaming.rules /etc/udev/rules.d/70-gx-gaming.rules
sudo udevadm control --reload-rules
```

重新插拔鼠标后生效。也可保持当前连接，针对已确认的 Vendor HID 节点立即触发：

```sh
sudo udevadm trigger --action=change /sys/class/hidraw/hidraw5
sudo udevadm settle
getfacl /dev/hidraw5
```

`hidraw5` 是本次连接的节点，重新插拔后编号可能变化。规则不依赖该编号；手动触发和核验命令需要使用当时的正确节点。ACL应包含当前桌面用户的有效 `rw-` 权限。

## 匹配范围

VID/PID 位于USB设备父节点，接口号位于USB接口父节点，使用两条规则分别匹配。临时属性以点开头，仅在当前事件中使用。

当前普通鼠标接口为 `00`，Vendor HID接口为 `01`；规则仅开放后者。若客制固件修改VID/PID或接口布局，请按实际描述符调整规则。

本规则用于本机活动桌面会话。WebHID首次选择设备时仍需浏览器授权。

语法检查：

```sh
udevadm verify /home/zhuhy/workspace/projects/ideas/gx-gaming/contrib/udev/70-gx-gaming.rules
```
